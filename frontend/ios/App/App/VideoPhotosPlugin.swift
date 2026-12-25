import Capacitor
import Foundation
import Photos

class DittyBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        VideoPhotosPlugin.removeAbandonedExports()
        bridge?.registerPluginInstance(VideoPhotosPlugin())
        bridge?.registerPluginInstance(SingingAudioPlugin())
    }
}

@objc(VideoPhotosPlugin)
public class VideoPhotosPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VideoPhotosPlugin"
    public let jsName = "VideoPhotos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "encode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelEncode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveVideo", returnType: CAPPluginReturnPromise)
    ]

    private let queue = DispatchQueue(label: "video.ditty.encoder", qos: .userInitiated)
    private let lock = NSLock()
    private var jobs: [String: OfflineEncoder] = [:]

    @objc func encode(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing export ID.")
            return
        }
        let encoder = OfflineEncoder()
        lock.lock()
        guard jobs[id] == nil else {
            lock.unlock()
            call.reject("Export ID already in use.")
            return
        }
        jobs[id] = encoder
        lock.unlock()
        queue.async {
            defer {
                self.lock.lock()
                self.jobs[id] = nil
                self.lock.unlock()
            }
            do {
                let data = try JSONSerialization.data(withJSONObject: call.options as NSDictionary)
                let plan = try JSONDecoder().decode(EncodePlan.self, from: data)
                let url = try encoder.write(plan) { progress in
                    self.notifyListeners("encodingProgress", data: ["id": id, "progress": progress])
                }
                call.resolve(["uri": url.absoluteString])
            } catch is CancellationError {
                call.reject("Video export cancelled.", "EXPORT_CANCELLED")
            } catch {
                call.reject(error.localizedDescription, "EXPORT_FAILED", error)
            }
        }
    }

    @objc func cancelEncode(_ call: CAPPluginCall) {
        if let id = call.getString("id") {
            lock.lock()
            let encoder = jobs[id]
            lock.unlock()
            encoder?.cancel()
        }
        call.resolve()
    }

    static func removeAbandonedExports() {
        let files = FileManager.default
        guard let cache = files.urls(for: .cachesDirectory, in: .userDomainMask).first,
              let entries = try? files.contentsOfDirectory(
                at: cache, includingPropertiesForKeys: [.isRegularFileKey], options: .skipsHiddenFiles
              ) else { return }
        for file in entries where file.lastPathComponent.hasPrefix("ditty-input-")
                || (file.lastPathComponent.hasPrefix("davids-ditty-")
                    && ["mp4", "webm"].contains(file.pathExtension.lowercased())) {
            if (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true {
                try? files.removeItem(at: file)
            }
        }
    }

    @objc func saveVideo(_ call: CAPPluginCall) {
        let fileManager = FileManager.default
        guard let uri = call.getString("uri"),
              let url = URL(string: uri), url.isFileURL,
              let cache = fileManager.urls(for: .cachesDirectory, in: .userDomainMask).first else {
            call.reject("The finished video could not be opened.")
            return
        }
        let file = url.standardizedFileURL.resolvingSymlinksInPath()
        let cachePath = cache.standardizedFileURL.resolvingSymlinksInPath().path
        guard file.deletingLastPathComponent().path == cachePath,
              file.lastPathComponent.hasPrefix("davids-ditty-"),
              file.pathExtension.lowercased() == "mp4",
              fileManager.isReadableFile(atPath: file.path) else {
            call.reject("Photos can only save the finished MP4.")
            return
        }

        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                call.reject("Allow Ditty to add videos in Settings to save to Photos.", "PHOTOS_DENIED")
                return
            }

            PHPhotoLibrary.shared().performChanges({
                PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: file, options: nil)
            }) { saved, error in
                if saved {
                    call.resolve()
                } else {
                    call.reject("Could not save the video to Photos.", "PHOTOS_SAVE_FAILED", error)
                }
            }
        }
    }
}
