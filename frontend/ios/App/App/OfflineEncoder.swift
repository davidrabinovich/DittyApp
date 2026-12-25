import AVFoundation
import CoreImage
import ImageIO

struct EncodePlan: Decodable {
    struct Frame: Decodable, Equatable {
        let sprite: Int
        let x, y, angle, sx, sy: CGFloat
        let bg: Int
        let time: Double
        let palette, ray: Int
        let phase: CGFloat
    }
    let audio: String
    let sprites: [String]
    let frames: [Frame]
    let backgrounds: [String]
    let video: Bool
    let watermark: String
}

private enum EncodeError: LocalizedError {
    case invalidInput, image, video, audio, writing
    var errorDescription: String? {
        switch self {
        case .invalidInput: return "Invalid video export data."
        case .image: return "Could not open a video image."
        case .video: return "Could not decode the background video."
        case .audio: return "Could not read the song audio."
        case .writing: return "Could not finish encoding the MP4."
        }
    }
}

private func inputURL(_ uri: String) throws -> URL {
    guard let url = URL(string: uri), url.isFileURL,
          let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
        throw EncodeError.invalidInput
    }
    let file = url.standardizedFileURL.resolvingSymlinksInPath()
    guard file.deletingLastPathComponent().path == cache.standardizedFileURL.resolvingSymlinksInPath().path,
          file.lastPathComponent.hasPrefix("ditty-input-") else { throw EncodeError.invalidInput }
    return file
}

final class OfflineEncoder {
    private let cancellation = Progress(totalUnitCount: 1)
    func cancel() { cancellation.cancel() }

    func write(_ plan: EncodePlan, progress: (Double) -> Void) throws -> URL {
        if cancellation.isCancelled { throw CancellationError() }
        guard !plan.frames.isEmpty, plan.frames.count <= 3600,
              let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
            throw EncodeError.invalidInput
        }
        let renderer = try Renderer(plan)
        let audio = AVURLAsset(url: try inputURL(plan.audio))
        guard let track = audio.tracks(withMediaType: .audio).first else { throw EncodeError.audio }
        let reader = try AVAssetReader(asset: audio)
        let pcm = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM])
        guard reader.canAdd(pcm) else { throw EncodeError.audio }
        reader.add(pcm)
        let url = cache.appendingPathComponent("davids-ditty-" + UUID().uuidString + ".mp4")
        let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        var success = false
        defer {
            if reader.status == .reading { reader.cancelReading() }
            if !success {
                if writer.status == .writing { writer.cancelWriting() }
                try? FileManager.default.removeItem(at: url)
            }
        }
        let sound = AVAssetWriterInput(mediaType: .audio, outputSettings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000,
            AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 160000
        ])
        let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 960, AVVideoHeightKey: 720,
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6000000,
                                               AVVideoExpectedSourceFrameRateKey: 30]
        ])
        let adapter = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video,
            sourcePixelBufferAttributes: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                kCVPixelBufferWidthKey as String: 960, kCVPixelBufferHeightKey as String: 720,
                kCVPixelBufferCGImageCompatibilityKey as String: true,
                kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
                kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()
            ])
        guard writer.canAdd(video) else { throw EncodeError.writing }
        writer.add(video)
        guard writer.canAdd(sound) else { throw EncodeError.writing }
        writer.add(sound)
        guard reader.startReading() else { throw reader.error ?? EncodeError.audio }
        guard writer.startWriting() else { throw writer.error ?? EncodeError.writing }
        writer.startSession(atSourceTime: .zero)
        guard let pool = adapter.pixelBufferPool else { throw EncodeError.writing }

        // Interleave both inputs under encoder backpressure. No playback clock or dropped frames.
        var previous: CVPixelBuffer?
        var index = 0
        var audioDone = false
        var lastWrite = DispatchTime.now()
        while !audioDone || index < plan.frames.count {
            if cancellation.isCancelled { throw CancellationError() }
            guard writer.status == .writing else { throw writer.error ?? EncodeError.writing }
            let advanced = try autoreleasepool { () throws -> Bool in
                var wrote = false
                if !audioDone && sound.isReadyForMoreMediaData {
                    if let sample = pcm.copyNextSampleBuffer() {
                        guard sound.append(sample) else { throw writer.error ?? EncodeError.audio }
                    } else {
                        guard reader.status == .completed else { throw reader.error ?? EncodeError.audio }
                        sound.markAsFinished()
                        audioDone = true
                    }
                    wrote = true
                }
                if index < plan.frames.count && video.isReadyForMoreMediaData {
                    let buffer: CVPixelBuffer
                    if let cached = previous, index > 0, plan.frames[index] == plan.frames[index - 1] {
                        buffer = cached
                    } else {
                        previous = nil
                        var pixel: CVPixelBuffer?
                        guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixel) == kCVReturnSuccess,
                              let fresh = pixel else { throw EncodeError.writing }
                        try renderer.draw(plan.frames[index], into: fresh)
                        buffer = fresh
                        previous = fresh
                    }
                    guard adapter.append(buffer, withPresentationTime: CMTime(value: Int64(index), timescale: 30))
                    else { throw writer.error ?? EncodeError.writing }
                    index += 1
                    if index % 6 == 0 { progress(Double(index) / Double(plan.frames.count)) }
                    if index == plan.frames.count { video.markAsFinished() }
                    wrote = true
                }
                return wrote
            }
            if advanced {
                lastWrite = .now()
            } else {
                guard DispatchTime.now() < lastWrite + .seconds(30) else { throw EncodeError.writing }
                Thread.sleep(forTimeInterval: 0.001)
            }
        }
        writer.endSession(atSourceTime: CMTime(value: Int64(index), timescale: 30))
        let done = DispatchSemaphore(value: 0)
        writer.finishWriting { done.signal() }
        guard done.wait(timeout: .now() + .seconds(30)) == .success, writer.status == .completed
        else { throw writer.error ?? EncodeError.writing }
        if cancellation.isCancelled { throw CancellationError() }
        success = true
        return url
    }
}

// Decode sequentially, restarting only at a loop boundary. Keep just one future sample.
private final class Movie {
    private let asset: AVURLAsset
    private let track: AVAssetTrack
    private let context = CIContext(options: [.cacheIntermediates: false])
    private var reader: AVAssetReader?
    private var output: AVAssetReaderTrackOutput?
    private var next: CMSampleBuffer?
    private var current: CGImage?
    private var last = -1.0

    init(_ url: URL) throws {
        let source = AVURLAsset(url: url)
        guard let video = source.tracks(withMediaType: .video).first else { throw EncodeError.video }
        asset = source
        track = video
    }

    func image(at seconds: Double) throws -> CGImage {
        if reader == nil || seconds < last {
            reader?.cancelReading()
            let source = try AVAssetReader(asset: asset)
            let frames = AVAssetReaderTrackOutput(track: track, outputSettings: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
            ])
            frames.alwaysCopiesSampleData = false
            guard source.canAdd(frames) else { throw EncodeError.video }
            source.add(frames)
            if seconds > 0 && seconds < asset.duration.seconds {
                source.timeRange = CMTimeRange(start: CMTime(seconds: seconds, preferredTimescale: 60000),
                                               end: asset.duration)
            }
            guard source.startReading() else { throw source.error ?? EncodeError.video }
            output = frames
            reader = source
            next = frames.copyNextSampleBuffer()
            current = nil
        }
        last = seconds
        var selected: CMSampleBuffer?
        while let sample = next {
            if (current != nil || selected != nil) && CMSampleBufferGetPresentationTimeStamp(sample).seconds > seconds {
                break
            }
            selected = sample
            next = output?.copyNextSampleBuffer()
        }
        if reader?.status == .failed { throw reader?.error ?? EncodeError.video }
        if let sample = selected, let buffer = CMSampleBufferGetImageBuffer(sample) {
            let source = CIImage(cvPixelBuffer: buffer)
            // Track transforms use top-left coordinates. Core Image uses bottom-left.
            let flip = CGAffineTransform(scaleX: 1, y: -1)
            let oriented = source.transformed(by: flip.concatenating(track.preferredTransform).concatenating(flip))
            let scale = max(960 / oriented.extent.width, 720 / oriented.extent.height)
            let image = oriented.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            let crop = CGRect(x: image.extent.midX - 480, y: image.extent.midY - 360, width: 960, height: 720)
            current = context.createCGImage(image, from: crop)
        }
        guard let image = current else { throw EncodeError.video }
        return image
    }
}

private final class Still {
    private let source: CGImageSource
    private var ends: [Double] = []
    private var cached: (Int, CGImage)?

    init(_ url: URL) throws {
        guard let file = CGImageSourceCreateWithURL(url as CFURL, nil),
              CGImageSourceGetCount(file) > 0 else { throw EncodeError.image }
        source = file
        if CGImageSourceGetType(file) as String? == "com.compuserve.gif" {
            for i in 0..<CGImageSourceGetCount(file) {
                let props = CGImageSourceCopyPropertiesAtIndex(file, i, nil) as? [String: Any]
                let gif = props?[kCGImagePropertyGIFDictionary as String] as? [String: Any]
                let delay = gif?[kCGImagePropertyGIFUnclampedDelayTime as String] as? Double
                    ?? gif?[kCGImagePropertyGIFDelayTime as String] as? Double ?? 0.1
                ends.append((ends.last ?? 0) + (delay > 0 ? max(0.02, delay) : 0.1))
            }
        }
    }

    func image(at seconds: Double) throws -> CGImage {
        let elapsed = seconds.truncatingRemainder(dividingBy: ends.last ?? 1)
        let index = ends.firstIndex { elapsed < $0 } ?? 0
        if let (i, image) = cached, i == index { return image }
        let options: [String: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways as String: true,
            kCGImageSourceCreateThumbnailWithTransform as String: true,
            kCGImageSourceThumbnailMaxPixelSize as String: 4096,
            kCGImageSourceShouldCacheImmediately as String: true
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, index, options as CFDictionary)
        else { throw EncodeError.image }
        let covered = try Renderer.cover(image)
        cached = (index, covered)
        return covered
    }
}

private final class Renderer {
    private static let space = CGColorSpace(name: CGColorSpace.sRGB)!
    private static let bounds = CGRect(x: 0, y: 0, width: 960, height: 720)
    private static let bitmap = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
    private let sprites: [URL]
    private let backgrounds: [URL]
    private let watermark: CGImage
    private let movie: Movie?
    private var still: (Int, Still)?
    private var sprite: (Int, CGImage)?
    private var glows: [Int: CGImage] = [:]

    init(_ plan: EncodePlan) throws {
        sprites = try plan.sprites.map(inputURL)
        let urls = try plan.backgrounds.map(inputURL)
        backgrounds = urls
        watermark = try Self.png(inputURL(plan.watermark))
        if plan.video {
            guard urls.count == 1 else { throw EncodeError.invalidInput }
            movie = try Movie(urls[0])
        } else {
            movie = nil
        }
    }

    private static func png(_ url: URL) throws -> CGImage {
        let options = [kCGImageSourceShouldCacheImmediately as String: true] as CFDictionary
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, options) else { throw EncodeError.image }
        return image
    }

    static func cover(_ image: CGImage) throws -> CGImage {
        guard let ctx = CGContext(data: nil, width: 960, height: 720, bitsPerComponent: 8, bytesPerRow: 3840,
                                  space: space, bitmapInfo: bitmap) else { throw EncodeError.writing }
        let w = CGFloat(image.width), h = CGFloat(image.height)
        let scale = max(960 / w, 720 / h)
        ctx.interpolationQuality = .high
        ctx.setFillColor(gray: 0, alpha: 1)
        ctx.fill(bounds)
        ctx.draw(image, in: CGRect(x: 480 - w * scale / 2, y: 360 - h * scale / 2,
                                   width: w * scale, height: h * scale))
        guard let crop = ctx.makeImage() else { throw EncodeError.writing }
        return crop
    }

    private func glow(_ index: Int) throws -> CGImage {
        if let image = glows[index] { return image }
        let colors: [[CGFloat]] = [[74,22,121], [70,25,85], [22,77,87], [117,52,33]]
        guard colors.indices.contains(index) else { throw EncodeError.invalidInput }
        let components = (colors[index] + [255,17,11,25,255]).map { $0 / 255 }
        guard let gradient = CGGradient(colorSpace: Self.space, colorComponents: components, locations: nil, count: 2),
              let ctx = CGContext(data: nil, width: 960, height: 720, bitsPerComponent: 8, bytesPerRow: 3840,
                                  space: Self.space, bitmapInfo: Self.bitmap) else { throw EncodeError.writing }
        ctx.drawRadialGradient(gradient, startCenter: CGPoint(x: 480, y: 720 * 0.58), startRadius: 0,
                               endCenter: CGPoint(x: 480, y: 360), endRadius: 960 * 0.64,
                               options: .drawsAfterEndLocation)
        guard let image = ctx.makeImage() else { throw EncodeError.writing }
        glows[index] = image
        return image
    }

    func draw(_ frame: EncodePlan.Frame, into buffer: CVPixelBuffer) throws {
        guard CVPixelBufferLockBaseAddress(buffer, []) == kCVReturnSuccess else { throw EncodeError.writing }
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let base = CVPixelBufferGetBaseAddress(buffer),
              let ctx = CGContext(data: base, width: 960, height: 720, bitsPerComponent: 8,
                                  bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                                  space: Self.space, bitmapInfo: Self.bitmap) else { throw EncodeError.writing }
        ctx.interpolationQuality = .high
        if frame.bg == -1 {
            ctx.draw(try glow(frame.palette), in: Self.bounds)
            if frame.ray >= 0 {
                let radius = 190 + frame.phase * 150
                ctx.setStrokeColor(gray: 1, alpha: 0.28 * (1 - frame.phase))
                ctx.setLineWidth(4)
                for i in 0..<12 {
                    let angle = CGFloat(i) * CGFloat.pi / 6 + CGFloat(frame.ray) * 0.37
                    let dx = cos(angle), dy = -sin(angle)
                    ctx.move(to: CGPoint(x: 480 + dx * radius, y: 360 + dy * radius))
                    ctx.addLine(to: CGPoint(x: 480 + dx * (radius + 23), y: 360 + dy * (radius + 23)))
                }
                ctx.strokePath()
            }
        } else {
            guard backgrounds.indices.contains(frame.bg) else { throw EncodeError.invalidInput }
            let image: CGImage
            if let movie = movie {
                image = try movie.image(at: frame.time)
            } else {
                if still?.0 != frame.bg { still = (frame.bg, try Still(backgrounds[frame.bg])) }
                guard let photo = still?.1 else { throw EncodeError.image }
                image = try photo.image(at: frame.time)
            }
            ctx.draw(image, in: Self.bounds)
            ctx.setFillColor(gray: 0, alpha: 1.0 / 3.0)
            ctx.fill(Self.bounds)
        }
        guard sprites.indices.contains(frame.sprite) else { throw EncodeError.invalidInput }
        if sprite?.0 != frame.sprite { sprite = (frame.sprite, try Self.png(sprites[frame.sprite])) }
        guard let image = sprite?.1 else { throw EncodeError.image }
        ctx.saveGState()
        ctx.translateBy(x: frame.x, y: 720 - frame.y)
        ctx.rotate(by: -frame.angle)
        ctx.scaleBy(x: frame.sx, y: frame.sy)
        let w = CGFloat(image.width), h = CGFloat(image.height)
        ctx.draw(image, in: CGRect(x: -w / 2, y: -h / 2, width: w, height: h))
        ctx.restoreGState()
        ctx.draw(watermark, in: Self.bounds)
    }
}
