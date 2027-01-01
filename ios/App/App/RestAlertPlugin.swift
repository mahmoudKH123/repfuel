import Capacitor
import UserNotifications

/// "Rest over": an alert the phone plays by itself when a rest between sets ends, also when locked or when RepFuel is closed.
/// Set on the phone, so it needs no server, no internet and no paid Apple account.
@objc(RestAlertPlugin)
public class RestAlertPlugin: CAPPlugin, CAPBridgedPlugin, NotificationHandlerProtocol {
    public let identifier = "RestAlertPlugin"
    public let jsName = "RestAlert"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "allowed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    /// One fixed name, so a new rest always replaces the last one and old alerts don't pile up.
    private let id = "rf-rest"
    private var center: UNUserNotificationCenter { .current() }

    override public func load() {
        bridge?.notificationRouter.localNotificationHandler = self
    }

    // MARK: - Called from the app

    /// "yes", "no", or "unasked" when iPhone hasn't asked yet.
    @objc func allowed(_ call: CAPPluginCall) {
        center.getNotificationSettings { settings in
            switch settings.authorizationStatus {
            case .notDetermined: call.resolve(["state": "unasked"])
            case .denied: call.resolve(["state": "no"])
            default: call.resolve(["state": "yes"])
            }
        }
    }

    /// Shows iPhone's own question the first time; after that it only gives the saved answer.
    @objc func ask(_ call: CAPPluginCall) {
        center.requestAuthorization(options: [.alert, .sound]) { yes, _ in call.resolve(["state": yes ? "yes" : "no"]) }
    }

    /// Sets the alert for the moment the rest ends (milliseconds since 1970), in place of the one before.
    @objc func set(_ call: CAPPluginCall) {
        guard let at = call.getDouble("at") else { return call.reject("The rest has no end time.") }
        let content = UNMutableNotificationContent()
        content.title = call.getString("title") ?? "Rest over"
        content.body = call.getString("body") ?? ""
        content.sound = .default
        center.requestAuthorization(options: [.alert, .sound]) { yes, _ in
            self.clear()
            let seconds = at / 1000 - Date().timeIntervalSince1970
            // Not allowed, or the rest ended while iPhone was asking: nothing to set.
            guard yes, seconds > 0 else { return call.resolve() }
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
            self.center.add(UNNotificationRequest(identifier: self.id, content: content, trigger: trigger)) { error in
                if let error { call.reject("The alert was not set: \(error.localizedDescription)", nil, error) } else { call.resolve() }
            }
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        clear()
        call.resolve()
    }

    private func clear() {
        center.removePendingNotificationRequests(withIdentifiers: [id])
        center.removeDeliveredNotifications(withIdentifiers: [id])
    }

    // MARK: - From iPhone

    /// With RepFuel open: still shown, with its sound, as you may be on another page.
    public func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions { [.banner, .sound] }

    /// Tapped: iPhone opens RepFuel by itself.
    public func didReceive(response: UNNotificationResponse) {}
}
