import AppKit

let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)

for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let pixels = size * scale
        let bitmap = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
            bytesPerRow: 0, bitsPerPixel: 0
        )!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        NSGraphicsContext.current!.cgContext.scaleBy(x: CGFloat(pixels) / 100, y: CGFloat(pixels) / 100)
        NSColor(srgbRed: 0.24, green: 0.31, blue: 0.21, alpha: 1).setFill()
        NSBezierPath(roundedRect: NSRect(x: 10, y: 10, width: 80, height: 80), xRadius: 20, yRadius: 20).fill()

        NSColor(srgbRed: 0.91, green: 0.89, blue: 0.80, alpha: 1).setStroke()
        for offset in [0.0, 8.0, 16.0] {
            let mark = NSBezierPath()
            mark.lineWidth = 3.7
            mark.lineJoinStyle = .round
            mark.lineCapStyle = .round
            mark.move(to: NSPoint(x: 29, y: 49 - offset))
            mark.line(to: NSPoint(x: 50, y: 39 - offset))
            mark.line(to: NSPoint(x: 71, y: 49 - offset))
            if offset == 0 {
                mark.line(to: NSPoint(x: 50, y: 60))
                mark.close()
            }
            mark.stroke()
        }
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale == 2 ? "@2x" : ""
        let name = "icon_\(size)x\(size)\(suffix).png"
        try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent(name))
    }
}
