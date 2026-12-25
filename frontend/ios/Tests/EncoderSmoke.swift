// On macOS, from frontend:
// xcrun swiftc ios/App/App/OfflineEncoder.swift ios/Tests/EncoderSmoke.swift -o /tmp/ditty-test && /tmp/ditty-test
import Foundation
import AVFoundation
import ImageIO

@main
enum EncoderSmoke {
    static func main() throws {
        let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        let prefix = "ditty-input-" + UUID().uuidString
        let audio = cache.appendingPathComponent(prefix + ".wav")
        let sprite = cache.appendingPathComponent(prefix + ".png")
        defer {
            try? FileManager.default.removeItem(at: audio)
            try? FileManager.default.removeItem(at: sprite)
        }
        let format = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 2)!
        let silence = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 24000)!
        silence.frameLength = 24000
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 24000,
            AVLinearPCMBitDepthKey: 16, AVNumberOfChannelsKey: 2, AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false]
        try AVAudioFile(forWriting: audio, settings: settings).write(from: silence)
        let ctx = CGContext(data: nil, width: 32, height: 32, bitsPerComponent: 8, bytesPerRow: 128,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.setFillColor(gray: 1, alpha: 1)
        ctx.fill(CGRect(x: 0, y: 0, width: 16, height: 16))
        let destination = CGImageDestinationCreateWithURL(sprite as CFURL, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(destination, ctx.makeImage()!, nil)
        precondition(CGImageDestinationFinalize(destination))
        let frame = EncodePlan.Frame(sprite: 0, x: 480, y: 360, angle: 0, sx: 1, sy: 1,
                                     bg: -1, time: 0, palette: 0, ray: 2, phase: 0.5)
        let plan = EncodePlan(audio: audio.absoluteString, sprites: [sprite.absoluteString],
                              frames: Array(repeating: frame, count: 105), backgrounds: [],
                              video: false, watermark: sprite.absoluteString)
        let job = OfflineEncoder()
        let url = try job.write(plan) { _ in }
        defer { try? FileManager.default.removeItem(at: url) }
        let result = AVURLAsset(url: url)
        precondition(abs(result.duration.seconds - 3.5) < 0.034)
        let video = result.tracks(withMediaType: .video)[0]
        precondition(video.naturalSize == CGSize(width: 960, height: 720))
        precondition(abs(video.nominalFrameRate - 30) < 0.01)
        precondition(abs(result.tracks(withMediaType: .audio)[0].timeRange.duration.seconds - 1) < 0.05)
        let reader = try AVAssetReader(asset: result)
        let output = AVAssetReaderTrackOutput(track: video, outputSettings: nil)
        reader.add(output)
        precondition(reader.startReading())
        var count = 0
        while output.copyNextSampleBuffer() != nil { count += 1 }
        precondition(count == 105)
        let cancelled = OfflineEncoder()
        cancelled.cancel()
        do {
            _ = try cancelled.write(plan) { _ in }
            fatalError("expected cancellation")
        } catch is CancellationError {}
    }
}
