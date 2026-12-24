// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "DittyNativeAudio",
    platforms: [.iOS(.v15)],
    products: [.library(name: "DittyWorld", targets: ["DittyWorld"])],
    targets: [
        .target(
            name: "DittyWorld",
            exclude: ["Vendor/World/LICENSE.txt"],
            publicHeadersPath: "include",
            cxxSettings: [.headerSearchPath("Vendor/World")]
        )
    ],
    cxxLanguageStandard: .cxx11
)
