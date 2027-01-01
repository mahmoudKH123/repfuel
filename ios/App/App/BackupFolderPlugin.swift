import Capacitor
import UIKit
import UniformTypeIdentifiers

/// Saves into a folder the user picks once (iCloud Drive > RepFuel): backups as "Backup 1.json", "Backup 2.json"...
/// in its Backups folder, and a copy of each weekly report in its Reports folder.
/// The folder is remembered with a bookmark, which needs no iCloud entitlement, so it works with a free Apple account.
@objc(BackupFolderPlugin)
public class BackupFolderPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "BackupFolderPlugin"
    public let jsName = "BackupFolder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "folder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "choose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveReport", returnType: CAPPluginReturnPromise)
    ]

    private let bookmarkKey = "rf-backup-folder"
    private let numberKey = "rf-backup-number"
    private let backups = "Backups", reports = "Reports"
    private let work = DispatchQueue(label: "repfuel.backup")

    /// The call waiting for the folder picker, and the backup to save once a folder is picked. Main thread only.
    private var waiting: (call: CAPPluginCall, data: Data?)?

    private struct Problem: LocalizedError {
        let errorDescription: String?
        init(_ text: String) { errorDescription = text }
    }

    // MARK: - Called from the app

    /// The remembered folder's name, or nothing when none is picked yet.
    @objc func folder(_ call: CAPPluginCall) {
        work.async {
            if let url = self.savedFolder() { call.resolve(["name": url.lastPathComponent]) } else { call.resolve([:]) }
        }
    }

    /// Opens the folder picker, to change the folder.
    @objc func choose(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.pick(call, data: nil) }
    }

    /// Saves the next numbered backup. Asks for the folder first when there is none, or when it is gone.
    @objc func save(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), !text.isEmpty else { return call.reject("There was nothing to save.") }
        let data = Data(text.utf8)
        work.async {
            if let url = self.savedFolder() {
                self.writeBackup(data, to: url, for: call)
            } else {
                DispatchQueue.main.async { self.pick(call, data: data) }
            }
        }
    }

    /// Keeps a copy of a weekly report. Never opens the folder picker, because the share sheet is opening at the same
    /// time: it answers with nothing when no folder is picked.
    @objc func saveReport(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty, !name.hasPrefix("."), !name.contains("/"),
              let data = Data(base64Encoded: call.getString("data") ?? ""), !data.isEmpty
        else { return call.reject("There was nothing to save.") }
        work.async {
            guard let url = self.savedFolder() else { return call.resolve([:]) }
            self.write(to: url, inside: self.reports, what: "report", for: call) { _, place in try self.keep(data, as: name, in: place) }
        }
    }

    // MARK: - The folder

    private func savedFolder() -> URL? {
        guard let bookmark = UserDefaults.standard.data(forKey: bookmarkKey) else { return nil }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: bookmark, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) else { return nil }
        // A deleted folder still resolves, but to the trash: a backup saved there would be lost.
        if url.pathComponents.contains(".Trash") { return nil }
        let open = url.startAccessingSecurityScopedResource()
        defer { if open { url.stopAccessingSecurityScopedResource() } }
        guard (try? url.checkResourceIsReachable()) == true else { return nil }
        if stale { try? remember(url) }
        return url
    }

    /// Call while the folder is open for access.
    private func remember(_ url: URL) throws {
        let bookmark = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
        UserDefaults.standard.set(bookmark, forKey: bookmarkKey)
    }

    private func pick(_ call: CAPPluginCall, data: Data?) {
        guard waiting == nil else { return call.reject("The folder picker is already open.") }
        guard let screen = bridge?.viewController else { return call.reject("The folder picker couldn't open.") }
        waiting = (call, data)
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
        picker.delegate = self
        picker.allowsMultipleSelection = false
        screen.present(picker, animated: true)
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let (call, data) = waiting else { return }
        waiting = nil
        guard let url = urls.first else { return call.resolve(["cancelled": true]) }
        work.async {
            let open = url.startAccessingSecurityScopedResource()
            defer { if open { url.stopAccessingSecurityScopedResource() } }
            do { try self.remember(url) } catch { return call.reject("That folder can't be used: \(error.localizedDescription)") }
            if let data { self.writeBackup(data, to: url, for: call) } else { call.resolve(["name": url.lastPathComponent]) }
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        guard let (call, _) = waiting else { return }
        waiting = nil
        call.resolve(["cancelled": true])
    }

    // MARK: - Saving

    private func writeBackup(_ data: Data, to folder: URL, for call: CAPPluginCall) {
        write(to: folder, inside: backups, what: "backup", for: call) { picked, place in try self.writeNext(data, in: place, after: picked) }
    }

    /// Opens the picked folder, makes the folder inside it when it isn't there, and tells the app where the file went.
    private func write(to folder: URL, inside: String, what: String, for call: CAPPluginCall, _ body: (_ picked: URL, _ place: URL) throws -> String) {
        let open = folder.startAccessingSecurityScopedResource()
        defer { if open { folder.stopAccessingSecurityScopedResource() } }
        var outcome: Result<String, Error> = .failure(Problem("The folder didn't answer."))
        var blocked: NSError?
        NSFileCoordinator().coordinate(writingItemAt: folder, options: .forMerging, error: &blocked) { picked in
            outcome = Result {
                let place = picked.appendingPathComponent(inside, isDirectory: true)
                try FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
                return try body(picked, place)
            }
        }
        if let blocked { outcome = .failure(blocked) }
        switch outcome {
        case .success(let name): call.resolve(["name": name, "folder": "\(folder.lastPathComponent) › \(inside)"])
        case .failure(let error): call.reject("The \(what) was not saved: \(error.localizedDescription)", nil, error)
        }
    }

    /// `picked` is the folder around it: backups were saved there before they had their own folder, and still count.
    private func writeNext(_ data: Data, in folder: URL, after picked: URL) throws -> String {
        // If the folder can't be read this throws: guessing "Backup 1" could hide newer backups.
        let names = try [picked, folder].flatMap { try FileManager.default.contentsOfDirectory(atPath: $0.path) }
        let used = names.compactMap(Self.number).max() ?? 0
        // The last number is remembered too, so deleting the newest backup never hands its number out again.
        var next = max(used, UserDefaults.standard.integer(forKey: numberKey)) + 1
        while true {
            let name = "Backup \(next)", file = folder.appendingPathComponent("\(name).json")
            do {
                try data.write(to: file, options: .withoutOverwriting)
            } catch CocoaError.fileWriteFileExists {
                next += 1
                continue
            }
            guard try Data(contentsOf: file) == data else { throw Problem("the saved file doesn't match. Try again.") }
            UserDefaults.standard.set(next, forKey: numberKey)
            return name
        }
    }

    /// Nothing is ever replaced: the same report again is left as it is, a changed one is saved next to it as "... 2".
    private func keep(_ data: Data, as file: String, in folder: URL) throws -> String {
        let base = (file as NSString).deletingPathExtension, type = (file as NSString).pathExtension
        for n in 1..<1000 {
            let name = (n == 1 ? base : "\(base) \(n)") + ".\(type)", url = folder.appendingPathComponent(name)
            do {
                try data.write(to: url, options: .withoutOverwriting)
            } catch CocoaError.fileWriteFileExists {
                if (try? Data(contentsOf: url)) == data { return name }
                continue
            }
            guard try Data(contentsOf: url) == data else { throw Problem("the saved file doesn't match. Try again.") }
            return name
        }
        throw Problem("there are too many with this name.")
    }

    /// 12 for "Backup 12.json", also when iCloud keeps only a placeholder on the phone (".Backup 12.json.icloud").
    private static func number(_ file: String) -> Int? {
        var name = file
        if name.hasPrefix("."), name.hasSuffix(".icloud") { name = String(name.dropFirst().dropLast(7)) }
        guard name.hasPrefix("Backup "), name.hasSuffix(".json") else { return nil }
        let digits = name.dropFirst(7).dropLast(5)
        guard !digits.isEmpty, digits.count < 10, digits.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
        return Int(digits)
    }
}
