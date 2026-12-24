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
        CAPPluginMethod(name: "saveVideo", returnType: CAPPluginReturnPromise)
    ]

    static func removeAbandonedExports() {
        let files = FileManager.default
        guard let cache = files.urls(for: .cachesDirectory, in: .userDomainMask).first,
              let entries = try? files.contentsOfDirectory(
                at: cache, includingPropertiesForKeys: [.isRegularFileKey], options: .skipsHiddenFiles
              ) else { return }
        for file in entries where file.lastPathComponent.hasPrefix("davids-ditty-")
                && ["mp4", "webm"].contains(file.pathExtension.lowercased()) {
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
