// Run from the site root. Use --write only to regenerate the static Apple invitation.
import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import Vision

let invitation = "https://testflight.apple.com/join/btHHRKJE"
let path = URL(fileURLWithPath: "assets/testflight.png")
let context = CIContext()
let filter = CIFilter.qrCodeGenerator()
filter.message = Data(invitation.utf8)
filter.correctionLevel = "M"
guard let qr = filter.outputImage else { fatalError("Could not generate the invitation") }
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
guard let published = CIImage(contentsOf: path) else { fatalError("Missing invitation") }
for input in [published, published.transformed(by: CGAffineTransform(scaleX: 1/3, y: 1/3))] {
    let request = VNDetectBarcodesRequest()
    request.symbologies = [.qr]
    try VNImageRequestHandler(ciImage: input).perform([request])
    guard request.results?.map({ $0.payloadStringValue }) == [invitation] else {
        fatalError("The code at \(input.extent.size) must open the current Roomable invitation")
    }
    print("Verified \(Int(input.extent.width))px Apple invitation")
}
