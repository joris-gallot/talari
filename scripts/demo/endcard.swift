// The end card of scripts/demo-video.sh, drawn over its desktop: Talari's logo and the site's address, centered on a
// transparent 1920x1080 PNG. Run as: swift scripts/demo/endcard.swift <logo svg> <output png>
import AppKit

let size = NSSize(width: 1920, height: 1080)
let logo = NSImage(contentsOfFile: CommandLine.arguments[1])!
let bitmap = NSBitmapImageRep(
  bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height), bitsPerSample: 8, samplesPerPixel: 4,
  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)

let width: CGFloat = 640
let height = width * logo.size.height / logo.size.width
logo.draw(in: NSRect(x: (size.width - width) / 2, y: size.height / 2 - height / 2 + 40, width: width, height: height))

// The app's primary ink (theme.json), as the logo's.
let ink = NSColor(srgbRed: 0x24 / 255, green: 0x1E / 255, blue: 0x1A / 255, alpha: 0.72)
let address = NSAttributedString(string: "talari.dev", attributes: [
  .font: NSFont.systemFont(ofSize: 44, weight: .medium), .foregroundColor: ink, .kern: -0.4,
])
let measured = address.size()
address.draw(at: NSPoint(x: (size.width - measured.width) / 2, y: size.height / 2 - height / 2 - 70))

NSGraphicsContext.current = nil
try! bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
