import AppKit

let source = NSImage(contentsOfFile: ".scratch/volc-connect/out.png")!
let size = NSSize(width: 2048, height: 2048)
let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: 2048,
    pixelsHigh: 2048,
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
source.draw(in: NSRect(origin: .zero, size: size))

let lineColor = NSColor(calibratedRed: 1, green: 0.18, blue: 0.12, alpha: 0.58)
let labelColor = NSColor(calibratedRed: 1, green: 0.95, blue: 0.80, alpha: 1)
for value in stride(from: 0, through: 2048, by: 100) {
    lineColor.setStroke()
    let vertical = NSBezierPath()
    vertical.lineWidth = value % 500 == 0 ? 3 : 1
    vertical.move(to: NSPoint(x: CGFloat(value), y: 0))
    vertical.line(to: NSPoint(x: CGFloat(value), y: 2048))
    vertical.stroke()

    let horizontal = NSBezierPath()
    horizontal.lineWidth = value % 500 == 0 ? 3 : 1
    horizontal.move(to: NSPoint(x: 0, y: CGFloat(value)))
    horizontal.line(to: NSPoint(x: 2048, y: CGFloat(value)))
    horizontal.stroke()

    if value % 200 == 0 {
        NSString(string: "x\(value)").draw(
            at: NSPoint(x: CGFloat(value) + 5, y: 1960),
            withAttributes: [
                .font: NSFont.monospacedSystemFont(ofSize: 18, weight: .bold),
                .foregroundColor: labelColor
            ]
        )
        NSString(string: "top\(2048 - value)").draw(
            at: NSPoint(x: 8, y: CGFloat(value) + 5),
            withAttributes: [
                .font: NSFont.monospacedSystemFont(ofSize: 18, weight: .bold),
                .foregroundColor: labelColor
            ]
        )
    }
}

NSGraphicsContext.restoreGraphicsState()
let data = rep.representation(using: .png, properties: [:])!
try data.write(to: URL(fileURLWithPath: ".scratch/boxbag-detail-set/preview/grid.png"))
