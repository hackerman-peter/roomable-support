// Run from the site root. Use --write only to regenerate the App Store QR code.
import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import Vision

let appStoreURL = "https://apps.apple.com/au/app/roomable/id6804918720"
let path = URL(fileURLWithPath: "assets/app-store.png")
let context = CIContext()
let filter = CIFilter.qrCodeGenerator()
filter.message = Data(appStoreURL.utf8)
filter.correctionLevel = "M"
guard let qr = filter.outputImage else { fatalError("Could not generate the QR code") }
// Core Image includes a one-module border. Provide four clear modules for scanning.
let bounds = qr.extent.insetBy(dx: -3, dy: -3)
let image = qr.composited(over: CIImage(color: .white).cropped(to: bounds))
func scaled(_ scale: CGFloat) -> CIImage {
    image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
}
if CommandLine.arguments.contains("--write") {
    try context.writePNGRepresentation(of: scaled(12), to: path, format: .RGBA8,
                                       colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
}
guard let published = CIImage(contentsOf: path) else { fatalError("Missing QR code") }
let displayScale = 148 / published.extent.width
for input in [published, published.transformed(by: CGAffineTransform(scaleX: displayScale, y: displayScale))] {
    let request = VNDetectBarcodesRequest()
    request.symbologies = [.qr]
    try VNImageRequestHandler(ciImage: input).perform([request])
    guard request.results?.map({ $0.payloadStringValue }) == [appStoreURL] else {
        fatalError("The code at \(input.extent.size) must open the Roomable App Store listing")
    }
    print("Verified \(Int(input.extent.width))px App Store QR code")
}
