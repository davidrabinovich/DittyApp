// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "NativeBacking",
    platforms: [.iOS(.v15)],
    products: [.library(name: "DittyBacking", targets: ["DittyBacking"])],
    targets: [
        .target(name: "DittyBacking", publicHeadersPath: "include")
    ]
)
