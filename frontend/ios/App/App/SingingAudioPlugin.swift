import Capacitor
import DittyBacking
import DittyWorld
import Foundation

@objc(SingingAudioPlugin)
public final class SingingAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SingingAudioPlugin"
    public let jsName = "SingingAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "analyze", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "synthesize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discardAnalysis", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "renderBacking", returnType: CAPPluginReturnPromise)
    ]

    private static let rate: Int32 = 24000
    private let queue = DispatchQueue(label: "audio.ditty.local-engine", qos: .userInitiated)
    private var analysis: Analysis?

    private struct Analysis {
        let id: String
        let frames: Int
        let bins: Int
        let spectrum: [Double]
        let noise: [Double]
    }

    private func pcmBase64(_ samples: [Float]) -> String {
        samples.withUnsafeBufferPointer { Data(buffer: $0).base64EncodedString() }
    }

    @objc func analyze(_ call: CAPPluginCall) {
        queue.async {
            self.analysis = nil
            guard let raw = call.getString("samples"), let data = Data(base64Encoded: raw),
                  data.count >= 4, data.count % 4 == 0, data.count <= 4 * 24_000 * 40 else {
                call.reject("The voice model returned invalid audio.")
                return
            }
            var samples = [Float](repeating: 0, count: data.count / 4)
            _ = samples.withUnsafeMutableBytes { data.copyBytes(to: $0) }
            let waveform = samples.map(Double.init)
            let count = Int32(waveform.count)
            var frames: Int32 = 0
            var bins: Int32 = 0
            guard ditty_world_dimensions(count, Self.rate, &frames, &bins) == 0 else {
                call.reject("Could not analyze the voice frames.")
                return
            }
            var f0 = [Double](repeating: 0, count: Int(frames))
            var times = f0
            var spectrum = [Double](repeating: 0, count: Int(frames) * Int(bins))
            var noise = spectrum
            guard ditty_world_analyze(waveform, count, Self.rate, frames, bins, &f0, &times, &spectrum, &noise) == 0 else {
                call.reject("Could not analyze the local voice.")
                return
            }
            let width = Int(bins)
            let power = (0..<Int(frames)).map { frame in
                let first = frame * width
                return 10 * log10(1e-10 + spectrum[first..<(first + width)].reduce(0, +))
            }
            let id = UUID().uuidString
            self.analysis = Analysis(id: id, frames: Int(frames), bins: width, spectrum: spectrum, noise: noise)
            call.resolve(["id": id, "f0": f0, "power": power])
        }
    }

    @objc func synthesize(_ call: CAPPluginCall) {
        queue.async {
            guard let state = self.analysis, state.id == call.getString("id"),
                  let indices = call.getArray("indices", Double.self),
                  let pitch = call.getArray("pitch", Double.self), indices.count == pitch.count,
                  !indices.isEmpty, indices.count <= 4800,
                  indices.allSatisfy({ $0.isFinite && $0 >= 0 && $0 <= Double(state.frames - 1) }),
                  pitch.allSatisfy({ $0.isFinite && $0 >= 0 }) else {
                call.reject("The local singing frames are invalid.")
                return
            }
            self.analysis = nil
            let width = state.bins
            var spectrum = [Double](repeating: 0, count: indices.count * width)
            var noise = spectrum
            for (i, frame) in indices.enumerated() {
                let lo = Int(frame)
                let hi = min(lo + 1, state.frames - 1)
                let fraction = frame - Double(lo)
                for bin in 0..<width {
                    let a = lo * width + bin
                    let b = hi * width + bin
                    spectrum[i * width + bin] = state.spectrum[a] * (1 - fraction) + state.spectrum[b] * fraction
                    noise[i * width + bin] = state.noise[a] * (1 - fraction) + state.noise[b] * fraction
                }
            }
            let frames = Int32(indices.count)
            let samples = ditty_world_output_count(frames, Self.rate)
            guard samples > 0 else {
                call.reject("The local voice output is empty.")
                return
            }
            var waveform = [Double](repeating: 0, count: Int(samples))
            guard ditty_world_synthesize(pitch, frames, spectrum, noise, Int32(width), Self.rate, samples, &waveform) == 0 else {
                call.reject("Could not render the local singing voice.")
                return
            }
            call.resolve(["samples": self.pcmBase64(waveform.map(Float.init))])
        }
    }

    @objc func discardAnalysis(_ call: CAPPluginCall) {
        queue.async {
            if self.analysis?.id == call.getString("id") { self.analysis = nil }
            call.resolve()
        }
    }

    @objc func renderBacking(_ call: CAPPluginCall) {
        queue.async {
            guard let bank = Bundle.main.url(forResource: "bank", withExtension: "sf2", subdirectory: "public/offline-audio"),
                  let frames = call.getInt("frames"), frames > 0, frames <= 24_000 * 24,
                  let programs = call.getArray("programs", Int.self), programs.count == 16,
                  programs.allSatisfy({ (-1...127).contains($0) }),
                  let input = call.getArray("events", [Int].self), input.count <= 4096 else {
                call.reject("The bundled instruments or music events are unavailable.")
                return
            }
            var events: [DittyBackingEvent] = []
            events.reserveCapacity(input.count)
            for event in input {
                guard event.count == 4, (0...frames).contains(event[0]),
                      (0...127).contains(event[1]), (0...15).contains(event[2]), (0...127).contains(event[3]) else {
                    call.reject("The bundled score contains an invalid music event.")
                    return
                }
                events.append(DittyBackingEvent(frame: Int32(event[0]), velocity: Int32(event[1]),
                    channel: Int32(event[2]), key: Int32(event[3])))
            }
            var waveform = [Float](repeating: 0, count: frames * 2)
            let presets = programs.map(Int32.init)
            let status = bank.path.withCString {
                ditty_backing_render($0, Self.rate, Int32(frames), presets, events, events.count, &waveform)
            }
            guard status == 0 else {
                call.reject("Could not play the bundled instruments.")
                return
            }
            call.resolve(["samples": self.pcmBase64(waveform)])
        }
    }
}
