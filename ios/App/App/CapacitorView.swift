import SwiftUI
import Capacitor
import WebKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        RepFuelViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// A web view whose keyboard comes without the bar above it (the arrows and the tick). A tap on an empty spot closes the
/// keyboard instead: iOS does that by itself.
class RepFuelWebView: WKWebView {
    override var inputAccessoryView: UIView? { nil }

    /// The page never scrolls as a whole: each screen scrolls inside itself and brings the field you type in into view.
    /// iOS still pushes everything up for a field low on the screen, so it is put straight back.
    private var still: NSKeyValueObservation?

    override init(frame: CGRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frame, configuration: configuration)
        still = scrollView.observe(\.contentOffset) { view, _ in
            if view.contentOffset != .zero { view.contentOffset = .zero }
        }
    }

    required init?(coder: NSCoder) { super.init(coder: coder) }
}

/// The app's web view, plus RepFuel's own iPhone code.
class RepFuelViewController: CAPBridgeViewController {
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        RepFuelWebView(frame: frame, configuration: configuration)
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(BackupFolderPlugin())
        bridge?.registerPluginInstance(RestAlertPlugin())
        bridge?.registerPluginInstance(HapticsPlugin())
        // iOS 26 and later shade the top of a scrolling view under the clock, in the web view's black. The page's own
        // green already runs to the top of the screen, so that shade is turned off.
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
        }
    }
}
