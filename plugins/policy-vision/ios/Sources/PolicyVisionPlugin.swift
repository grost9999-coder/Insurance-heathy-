import Capacitor
import Vision
import UIKit
import ImageIO

@objc(PolicyVisionPlugin)
public class PolicyVisionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PolicyVisionPlugin"
    public let jsName = "PolicyVision"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "recognize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise)
    ]

    @objc func isSupported(_ call: CAPPluginCall) {
        let request = VNRecognizeTextRequest()
        let languages = try? VNRecognizeTextRequest.supportedRecognitionLanguages(for: .accurate, revision: request.revision)
        call.resolve(["supported": languages?.contains(where: { $0.hasPrefix("zh-Hant") }) ?? false])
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
                    let request = VNRecognizeTextRequest()
                    request.recognitionLevel = .accurate
                    request.recognitionLanguages = ["zh-Hant", "en-US"]
                    request.usesLanguageCorrection = false
                    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up)
                    try handler.perform([request])
                    let observations = (request.results ?? []).filter { $0.topCandidates(1).first != nil }
                    // Vision returns fragments from separate table columns. Join fragments sharing a row.
                    var rows: [[VNRecognizedTextObservation]] = []
                    for observation in observations.sorted(by: { $0.boundingBox.midY > $1.boundingBox.midY }) {
                        if let index = rows.firstIndex(where: {
                            guard let first = $0.first else { return false }
                            return abs(first.boundingBox.midY - observation.boundingBox.midY) < min(first.boundingBox.height, observation.boundingBox.height) * 0.55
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
                    call.resolve(["text": text, "confidence": confidence])
                } catch {
                    call.reject("本機文字辨識失敗，請重新拍攝或重試。", nil, error)
                }
            }
        }
    }
}
