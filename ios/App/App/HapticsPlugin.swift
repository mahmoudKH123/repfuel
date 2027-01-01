import Capacitor
import CoreHaptics

/// Plays what src/ui/feels.ts describes on the phone's haptic engine. Never a sound, and it never touches your music.
@objc(HapticsPlugin)
public class HapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HapticsPlugin"
    public let jsName = "Haptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ready", returnType: CAPPluginReturnNone),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnNone)
    ]

    private var engine: CHHapticEngine?
    /// Everything happens here, in order, so the page never waits for it.
    private let work = DispatchQueue(label: "rf-haptics", qos: .userInteractive)

    /// Wakes the engine. iPhone puts it to sleep by itself when nothing has played for a while.
    @objc func ready(_ call: CAPPluginCall) { work.async { _ = self.awake() } }

    /// `beats`: [when (s), intensity, sharpness, length (s; 0 = one knock)]. `fade`: [when (s), strength] points over all of it.
    @objc func play(_ call: CAPPluginCall) {
        let beats = numbers(call.getArray("beats")), fade = numbers(call.getArray("fade"))
        #if DEBUG
        print("haptic \(call.getString("feel") ?? "") \(Int(Date().timeIntervalSince1970 * 1000))")
        #endif
        work.async {
            guard let engine = self.awake() else { return }
            let events = beats.filter { $0.count == 4 }.map { b in
                CHHapticEvent(eventType: b[3] > 0 ? .hapticContinuous : .hapticTransient, parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(b[1])),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: Float(b[2]))
                ], relativeTime: b[0], duration: b[3])
            }
            let points = fade.filter { $0.count == 2 }.map { CHHapticParameterCurve.ControlPoint(relativeTime: $0[0], value: Float($0[1])) }
            let curves = points.isEmpty ? [] : [CHHapticParameterCurve(parameterID: .hapticIntensityControl, controlPoints: points, relativeTime: 0)]
            do {
                try engine.makePlayer(with: CHHapticPattern(events: events, parameterCurves: curves)).start(atTime: CHHapticTimeImmediate)
            } catch {
                print("haptic failed: \(error.localizedDescription)")
                self.engine = nil // made again for the next one
            }
        }
    }

    private func numbers(_ a: JSArray?) -> [[Double]] {
        (a ?? []).compactMap { ($0 as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } }
    }

    private func awake() -> CHHapticEngine? {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return nil }
        if engine == nil {
            engine = try? CHHapticEngine()
            engine?.playsHapticsOnly = true
            engine?.isAutoShutdownEnabled = true
            engine?.resetHandler = { [weak self] in self?.work.async { self?.engine = nil } }
        }
        // Does nothing when it is running already.
        do { try engine?.start() } catch { engine = nil }
        return engine
    }
}
