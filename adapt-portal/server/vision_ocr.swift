import Foundation
import Vision
import PDFKit
import AppKit

func recognizeImage(_ cgImage: CGImage) -> [String] {
    var lines: [String] = []
    let semaphore = DispatchSemaphore(value: 0)
    let request = VNRecognizeTextRequest { req, _ in
        defer { semaphore.signal() }
        guard let observations = req.results as? [VNRecognizedTextObservation] else { return }
        for obs in observations {
            if let top = obs.topCandidates(1).first {
                lines.append(top.string)
            }
        }
    }
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    try? handler.perform([request])
    semaphore.wait()
    return lines
}

guard CommandLine.arguments.count > 1 else {
    exit(1)
}

let path = CommandLine.arguments[1]
let url = URL(fileURLWithPath: path)
let ext = url.pathExtension.lowercased()

var collectedLines: [String] = []

if ext == "pdf" {
    if let pdf = PDFDocument(url: url) {
        for idx in 0..<min(pdf.pageCount, 3) {
            if let page = pdf.page(at: idx) {
                if let text = page.string?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
                    collectedLines.append(text)
                } else {
                    let bounds = page.bounds(for: .mediaBox)
                    let scale: CGFloat = 2.0
                    let width = max(1, Int(bounds.width * scale))
                    let height = max(1, Int(bounds.height * scale))
                    let colorSpace = CGColorSpaceCreateDeviceRGB()
                    if let ctx = CGContext(
                        data: nil,
                        width: width,
                        height: height,
                        bitsPerComponent: 8,
                        bytesPerRow: 0,
                        space: colorSpace,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
                    ) {
                        ctx.setFillColor(NSColor.white.cgColor)
                        ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
                        ctx.scaleBy(x: scale, y: scale)
                        page.draw(with: .mediaBox, to: ctx)
                        if let cgImg = ctx.makeImage() {
                            collectedLines.append(contentsOf: recognizeImage(cgImg))
                        }
                    }
                }
            }
        }
    }
} else if let nsImage = NSImage(contentsOf: url),
          let cgImage = nsImage.cgImage(forProposedRect: nil, context: nil, hints: nil) {
    collectedLines.append(contentsOf: recognizeImage(cgImage))
}

print(collectedLines.joined(separator: "\n"))
