import UIKit
import Capacitor
import AuthenticationServices

@objc(PolicyGoogleAuthPlugin)
public class PolicyGoogleAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "PolicyGoogleAuthPlugin"
    public let jsName = "PolicyGoogleAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "login", returnType: CAPPluginReturnPromise)
    ]
    private var session: ASWebAuthenticationSession?
    private var anchor: UIWindow?

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return anchor ?? UIWindow()
    }

    @objc func login(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.session == nil,
                  let window = self.bridge?.viewController?.view.window,
                  let raw = call.getString("url"),
                  let url = URL(string: raw),
                  url.scheme == "https", url.host == "gdazgrcbkbsfqihkleve.supabase.co",
                  url.user == nil, url.password == nil, url.port == nil,
                  url.path == "/auth/v1/authorize"
            else { call.reject("無法開啟登入頁面"); return }
            self.anchor = window
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "com.hanben.policycheckup") { callback, _ in
                DispatchQueue.main.async {
                    self.session = nil
                    self.anchor = nil
                    guard let url = callback, url.scheme == "com.hanben.policycheckup",
                          url.host == "auth", url.path == "/callback" else {
                        call.reject("已取消登入或無法返回 App"); return
                    }
                    call.resolve(["url": url.absoluteString])
                }
            }
            self.session = session
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            if !session.start() {
                self.session = nil
                self.anchor = nil
                call.reject("無法啟動系統登入視窗")
            }
        }
    }
}
