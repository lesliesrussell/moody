import AppKit

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let sampler = NSColorSampler()

DispatchQueue.main.async {
    app.activate(ignoringOtherApps: true)
    sampler.show { color in
        if let rgb = color?.usingColorSpace(.sRGB) {
            func channel(_ value: CGFloat) -> Int {
                Int((min(max(value, 0), 1) * 255).rounded())
            }
            print(String(format: "#%02X%02X%02X", channel(rgb.redComponent), channel(rgb.greenComponent), channel(rgb.blueComponent)))
        }
        exit(0)
    }
}
app.run()
