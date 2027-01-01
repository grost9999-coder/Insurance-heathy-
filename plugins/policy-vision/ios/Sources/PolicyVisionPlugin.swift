import Capacitor
import Vision
import UIKit
import ImageIO
import PDFKit
import CoreImage
import AuthenticationServices

@objc(PolicyVisionPlugin)
public class PolicyVisionPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "PolicyVisionPlugin"
    public let jsName = "PolicyVision"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recognize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readTerms", returnType: CAPPluginReturnPromise)
    ]

    private var authSession: ASWebAuthenticationSession?
    private var authAnchor: ASPresentationAnchor?

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return authAnchor ?? ASPresentationAnchor()
    }

    @objc func authenticate(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw),
              url.scheme == "https", url.host == "gdazgrcbkbsfqihkleve.supabase.co",
              url.path == "/auth/v1/authorize",
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.queryItems?.first(where: { $0.name == "provider" })?.value == "google",
              parts.queryItems?.first(where: { $0.name == "redirect_to" })?.value == "com.hanben.policycheckup://auth/callback" else {
            call.reject("Google 登入網址不符，請重新登入。")
            return
        }
        DispatchQueue.main.async {
            guard self.authSession == nil, let anchor = self.bridge?.viewController?.view.window else {
                call.reject("登入視窗尚未就緒，請稍後重試。")
                return
            }
            self.authAnchor = anchor
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "com.hanben.policycheckup") { callback, error in
                DispatchQueue.main.async {
                    self.authSession = nil
                    self.authAnchor = nil
                    guard error == nil, let callback = callback,
                          callback.scheme == "com.hanben.policycheckup", callback.host == "auth",
                          callback.path == "/callback" else {
                        call.reject("Google 登入未完成或已取消，原保單資料不變。")
                        return
                    }
                    call.resolve(["url": callback.absoluteString])
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            self.authSession = session
            if !session.start() {
                self.authSession = nil
                self.authAnchor = nil
                call.reject("無法開啟系統登入視窗，請稍後重試。")
            }
        }
    }

    @objc func isSupported(_ call: CAPPluginCall) {
        let request = VNRecognizeTextRequest()
        let languages = try? VNRecognizeTextRequest.supportedRecognitionLanguages(for: .accurate, revision: request.revision)
        call.resolve(["supported": languages?.contains(where: { $0.hasPrefix("zh-Hant") }) ?? false])
    }

    // Runs entirely on device; original camera/photo-library bytes are never modified.
    private func rectifyDocument(_ image: CGImage) -> CGImage? {
        do {
            let request = VNDetectRectanglesRequest()
            request.maximumObservations = 3
            request.minimumConfidence = 0.7
            request.minimumAspectRatio = 0.3
            request.maximumAspectRatio = 1.0
            request.minimumSize = 0.3
            request.quadratureTolerance = 25
            try VNImageRequestHandler(cgImage: image, orientation: .up).perform([request])
            guard let page = request.results?.max(by: {
                $0.boundingBox.width * $0.boundingBox.height < $1.boundingBox.width * $1.boundingBox.height
            }), page.boundingBox.width * page.boundingBox.height >= 0.4 else { return nil }
            let w = CGFloat(image.width), h = CGFloat(image.height)
            func point(_ p: CGPoint) -> CIVector { CIVector(x: p.x * w, y: p.y * h) }
            guard let filter = CIFilter(name: "CIPerspectiveCorrection", parameters: [
                kCIInputImageKey: CIImage(cgImage: image),
                "inputTopLeft": point(page.topLeft), "inputTopRight": point(page.topRight),
                "inputBottomLeft": point(page.bottomLeft), "inputBottomRight": point(page.bottomRight)
            ]), let output = filter.outputImage else { return nil }
            let extent = output.extent
            guard extent.width.isFinite, extent.height.isFinite, extent.width >= 300, extent.height >= 300,
                  extent.width <= 4000, extent.height <= 4000 else { return nil }
            return CIContext().createCGImage(output, from: extent)
        } catch { return nil } // Retain original-image OCR if page edges cannot be detected.
    }

    @objc func recognize(_ call: CAPPluginCall) {
        guard let encoded = call.getString("base64"), encoded.count <= 36_000_000,
              let data = Data(base64Encoded: encoded) else {
            call.reject("圖片過大或無法讀取，請改用較小的 JPEG、PNG 或 HEIC 圖片。")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            autoreleasepool {
                do {
                    // Downsample before decoding full-resolution camera images, off the UI thread.
                    guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
                          let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                            kCGImageSourceCreateThumbnailFromImageAlways: true,
                            kCGImageSourceCreateThumbnailWithTransform: true,
                            kCGImageSourceThumbnailMaxPixelSize: 3200,
                            kCGImageSourceShouldCacheImmediately: true
                          ] as CFDictionary) else {
                        call.reject("圖片格式無法讀取，請改用 JPEG、PNG 或 HEIC 照片。")
                        return
                    }
                    let orientations: [(CGImagePropertyOrientation, Int)] = [(.up, 0), (.right, 90), (.down, 180), (.left, 270)]
                    let policyCues = ["保單", "保險", "被保險", "要保人", "險種", "保費", "保額", "契約", "住院", "身故", "繳費", "受益人"]
                    var bestText = ""
                    var bestConfidence = 0.0
                    var bestScore = -Double.infinity
                    var bestRotation = 0

                    var candidates = [cgImage]
                    if let corrected = self.rectifyDocument(cgImage) { candidates.append(corrected) }
                    var bestRectified = false
                    var bestFragments: [[String: Any]] = []
                    for (candidateIndex, candidateImage) in candidates.enumerated() {
                    for (orientation, degrees) in orientations {
                        let request = VNRecognizeTextRequest()
                        request.recognitionLevel = .accurate
                        request.recognitionLanguages = ["zh-Hant", "en-US"]
                        request.usesLanguageCorrection = false
                        do {
                            try VNImageRequestHandler(cgImage: candidateImage, orientation: orientation).perform([request])
                        } catch {
                            if !bestText.isEmpty { continue }
                            throw error
                        }
                        let observations = (request.results ?? []).filter { $0.topCandidates(1).first != nil }
                        // Estimate the page's residual slope before grouping columns.
                        // Tall vertical labels are kept separate, never allowed to absorb multiple rows.
                        let horizontal = observations.filter { $0.boundingBox.width > $0.boundingBox.height * 1.4 }
                        let slopes = horizontal.compactMap { item -> Double? in
                            let dx = Double(item.topRight.x - item.topLeft.x)
                            guard dx > 0.02 else { return nil }
                            let slope = Double(item.topRight.y - item.topLeft.y) / dx
                            return abs(slope) < 0.12 ? slope : nil
                        }.sorted()
                        let slope = slopes.isEmpty ? 0 : slopes[slopes.count / 2]
                        func baseline(_ o: VNRecognizedTextObservation) -> Double {
                            Double(o.boundingBox.midY) - slope * Double(o.boundingBox.midX)
                        }
                        var rows: [[VNRecognizedTextObservation]] = []
                        for observation in observations.sorted(by: { baseline($0) > baseline($1) }) {
                            let box = observation.boundingBox
                            if box.height > box.width * 2 { rows.append([observation]); continue }
                            if let index = rows.firstIndex(where: { row in
                                guard let first = row.first, first.boundingBox.height <= first.boundingBox.width * 2 else { return false }
                                let tolerance = Double(min(first.boundingBox.height, box.height)) * 0.45
                                return abs(baseline(first) - baseline(observation)) < tolerance
                            }) { rows[index].append(observation) }
                            else { rows.append([observation]) }
                        }
                        let text = rows.map { row in
                            row.sorted { $0.boundingBox.minX < $1.boundingBox.minX }
                                .compactMap { $0.topCandidates(1).first?.string }.joined(separator: "  ")
                        }.joined(separator: "\n")
                        let confidence = observations.isEmpty ? 0 : observations.reduce(0.0) {
                            $0 + Double($1.topCandidates(1).first?.confidence ?? 0)
                        } / Double(observations.count) * 100
                        let cueCount = policyCues.reduce(0) { $0 + (text.contains($1) ? 1 : 0) }
                        let lineCount = text.split(whereSeparator: \.isNewline).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.count
                        let score = confidence + Double(min(cueCount, 6)) * 12 + Double(min(lineCount, 30)) * 0.15
                        if score > bestScore {
                            bestText = text
                            bestConfidence = confidence
                            bestScore = score
                            bestRotation = degrees
                            bestRectified = candidateIndex > 0
                            bestFragments = observations.map { observation in
                                let box = observation.boundingBox
                                return ["text": observation.topCandidates(1).first?.string ?? "",
                                        "confidence": Double(observation.topCandidates(1).first?.confidence ?? 0),
                                        "x": Double(box.minX), "y": Double(1 - box.maxY),
                                        "width": Double(box.width), "height": Double(box.height)]
                            }
                        }
                        // Keep the common upright case fast; only search other orientations when the page looks wrong.
                        if degrees == 0 && confidence >= 82 && cueCount >= 4 { break }
                    }
                    }
                    call.resolve(["text": bestText, "confidence": bestConfidence, "rotationDegrees": bestRotation,
                                  "perspectiveCorrected": bestRectified, "fragments": bestFragments])
                } catch {
                    call.reject("本機文字辨識失敗，請重新拍攝或重試。", nil, error)
                }
            }
        }
    }
}

extension PolicyVisionPlugin {
    @objc func readTerms(_ call: CAPPluginCall) {
        if let encoded = call.getString("base64"), encoded.count <= 17_000_000,
           let data = Data(base64Encoded: encoded), data.count <= 12 * 1024 * 1024 {
            DispatchQueue.global(qos: .userInitiated).async { self.extractTerms(data, source: "本機檔案", call: call) }
            return
        }
        guard let value = call.getString("url"), let url = URL(string: value),
              url.scheme?.lowercased() == "https", url.user == nil, url.password == nil,
              let host = url.host, !host.isEmpty else { call.reject("請選擇有效 PDF，或公開 HTTPS 條款網址。"); return }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 25
        config.timeoutIntervalForResource = 30
        config.httpCookieStorage = nil
        let session = URLSession(configuration: config)
        session.dataTask(with: url) { data, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard error == nil, let response = response as? HTTPURLResponse,
                  (200...299).contains(response.statusCode), response.url?.scheme == "https",
                  let data = data, data.count <= 12 * 1024 * 1024 else {
                call.reject("無法下載條款或檔案超過 12 MB；可下載 PDF 後從本機匯入。")
                return
            }
            self.extractTerms(data, source: response.url?.absoluteString ?? value, call: call)
        }.resume()
    }
    private func extractTerms(_ data: Data, source: String, call: CAPPluginCall) {
        autoreleasepool {
            if data.starts(with: Data("%PDF-".utf8)) {
                guard let document = PDFDocument(data: data), !document.isLocked,
                      document.pageCount > 0, document.pageCount <= 80 else {
                    call.reject("PDF 無法讀取、已加密或超過 80 頁，請分份匯入。")
                    return
                }
                var pages: [String] = [], scanned = 0, warnings: [String] = []
                for n in 0..<document.pageCount {
                    guard let page = document.page(at: n) else { continue }
                    var text = page.string ?? ""
                    if text.trimmingCharacters(in: .whitespacesAndNewlines).count < 15 {
                        if scanned < 8 {
                            scanned += 1
                            if let image = page.thumbnail(of: CGSize(width: 1800, height: 2400), for: .mediaBox).cgImage {
                                let request = VNRecognizeTextRequest()
                                request.recognitionLevel = .accurate
                                request.recognitionLanguages = ["zh-Hant", "en-US"]
                                request.usesLanguageCorrection = false
                                do {
                                    try VNImageRequestHandler(cgImage: image, orientation: .up).perform([request])
                                    text = (request.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
                                        .compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
                                } catch { warnings.append("第 \(n + 1) 頁掃描辨識失敗") }
                            }
                        } else { warnings.append("第 \(n + 1) 頁為掃描頁，已超過單次 8 頁掃描辨識限制") }
                    }
                    pages.append("【第 \(n + 1) 頁】\n" + text)
                }
                let text = pages.joined(separator: "\n")
                guard text.count <= 300_000 else { call.reject("文字超過 30 萬字，請分份匯入。"); return }
                call.resolve(["text": text, "source": source, "links": [], "pages": document.pageCount, "warnings": warnings])
                return
            }
            guard var html = String(data: data, encoding: .utf8), html.count <= 1_000_000 else {
                call.reject("來源不是可讀 PDF 或 UTF-8 網頁，請改用條款檔案。")
                return
            }
            var links: [[String: String]] = []
            if let regex = try? NSRegularExpression(pattern: "href=[\"']([^\"']+\\.pdf(?:[^\"']*)?)[\"']", options: .caseInsensitive) {
                let ns = html as NSString
                for match in regex.matches(in: html, range: NSRange(location: 0, length: ns.length)).prefix(30) {
                    let ref = ns.substring(with: match.range(at: 1)).replacingOccurrences(of: "&amp;", with: "&")
                    if let url = URL(string: ref, relativeTo: URL(string: source))?.absoluteURL, url.scheme == "https" {
                        links.append(["title": "網頁中的 PDF 條款候選", "url": url.absoluteString])
                    }
                }
            }
            html = html.replacingOccurrences(of: "(?is)<(script|style)[^>]*>.*?</\\1>", with: "", options: .regularExpression)
            html = html.replacingOccurrences(of: "(?i)</?(?:p|div|br|tr|h[1-6])[^>]*>", with: "\n", options: .regularExpression)
            html = html.replacingOccurrences(of: "<[^>]+>", with: " ", options: .regularExpression)
            call.resolve(["text": String(html.prefix(300_000)), "source": source, "links": links, "isHtml": true])
        }
    }
}
