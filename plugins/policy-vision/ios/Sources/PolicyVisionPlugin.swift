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
              let data = Data(base64Encoded: encoded), let image = UIImage(data: data),
              let cgImage = image.cgImage else {
            call.reject("圖片無法讀取，請改用 JPEG 或 PNG 圖片。")
            return
        }
        let orientation: CGImagePropertyOrientation
        switch image.imageOrientation {
        case .up: orientation = .up
        case .down: orientation = .down
        case .left: orientation = .left
        case .right: orientation = .right
        case .upMirrored: orientation = .upMirrored
        case .downMirrored: orientation = .downMirrored
        case .leftMirrored: orientation = .leftMirrored
        case .rightMirrored: orientation = .rightMirrored
        @unknown default: orientation = .up
        }
        DispatchQueue.global(qos: .userInitiated).async {
            autoreleasepool {
                do {
                    let request = VNRecognizeTextRequest()
                    request.recognitionLevel = .accurate
                    request.recognitionLanguages = ["zh-Hant", "en-US"]
                    request.usesLanguageCorrection = false
                    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation)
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
