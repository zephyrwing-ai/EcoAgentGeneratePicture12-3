import AppKit

let source = NSImage(contentsOfFile: ".scratch/volc-connect/out.png")!
let sourceSize = source.size
let canvasSize = NSSize(width: 1800, height: 1200)
let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: Int(canvasSize.width),
    pixelsHigh: Int(canvasSize.height),
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
)!
let context = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = context

NSColor(calibratedWhite: 0.95, alpha: 1).setFill()
NSBezierPath(rect: NSRect(origin: .zero, size: canvasSize)).fill()

struct Crop {
    let name: String
    let x: CGFloat
    let top: CGFloat
    let width: CGFloat
    let height: CGFloat
}

let crops = [
    Crop(name: "handle", x: 1050, top: 120, width: 620, height: 520),
    Crop(name: "zipper", x: 900, top: 350, width: 1080, height: 430),
    Crop(name: "badge", x: 1320, top: 760, width: 420, height: 300),
    Crop(name: "side-pocket", x: 1650, top: 850, width: 380, height: 900),
    Crop(name: "fabric", x: 980, top: 1050, width: 580, height: 500),
    Crop(name: "bottom-seam", x: 900, top: 1550, width: 1050, height: 430)
]

let cardSize = NSSize(width: 560, height: 470)
let origins = [
    NSPoint(x: 60, y: 640),
    NSPoint(x: 620, y: 640),
    NSPoint(x: 1180, y: 640),
    NSPoint(x: 60, y: 120),
    NSPoint(x: 620, y: 120),
    NSPoint(x: 1180, y: 120)
]

let labelAttrs: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: 26, weight: .semibold),
    .foregroundColor: NSColor(calibratedWhite: 0.12, alpha: 1)
]

for (index, crop) in crops.enumerated() {
    let origin = origins[index]

    NSColor.white.setFill()
    NSBezierPath(roundedRect: NSRect(x: origin.x, y: origin.y, width: cardSize.width, height: cardSize.height), xRadius: 28, yRadius: 28).fill()

    let imageRect = NSRect(x: origin.x + 12, y: origin.y + 12, width: cardSize.width - 24, height: cardSize.height - 76)
    NSGraphicsContext.saveGraphicsState()
    NSBezierPath(roundedRect: imageRect, xRadius: 20, yRadius: 20).addClip()
    let srcRect = NSRect(
        x: crop.x,
        y: sourceSize.height - crop.top - crop.height,
        width: crop.width,
        height: crop.height
    )
    source.draw(in: imageRect, from: srcRect, operation: .sourceOver, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()

    NSString(string: crop.name).draw(
        at: NSPoint(x: origin.x + 24, y: origin.y + 26),
        withAttributes: labelAttrs
    )
}

NSGraphicsContext.restoreGraphicsState()
let output = rep.representation(using: .png, properties: [:])!
try output.write(to: URL(fileURLWithPath: ".scratch/boxbag-detail-set/preview/crops.png"))
print("saved crops.png")
