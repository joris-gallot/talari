// Draws the DMG window's background: paper, an arc from Talari to Applications, and the line saying what to do.
// Run by brand/make.py: swift brand/dmg.swift <out dir> <ink> <paper top> <paper bottom>
// Writes background.png (640x380) and background@2x.png. The icon centers in scripts/dmg/settings.py match the arc.
import AppKit

let args = CommandLine.arguments
let out = URL(fileURLWithPath: args[1])

func color(_ hex: String, _ alpha: CGFloat = 1) -> NSColor {
  let v = Int(hex.dropFirst(), radix: 16)!
  return NSColor(srgbRed: CGFloat(v >> 16 & 0xFF) / 255, green: CGFloat(v >> 8 & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: alpha)
}

let ink = color(args[2])
let size = NSSize(width: 640, height: 380)

func draw() {
  // Flipped by hand: AppKit's origin is bottom left, dmgbuild's icon centers are from the top left.
  let y = { (top: CGFloat) in size.height - top }
  NSGradient(starting: color(args[3]), ending: color(args[4]))!.draw(in: NSRect(origin: .zero, size: size), angle: -90)

  // The arc between the two icons (centers at x 160 and 480, y 140, 128 wide), over the gap; the head's two strokes
  // open 40 degrees either side of the arc's last tangent.
  let (start, c1, c2, end) = (NSPoint(x: 246, y: y(150)), NSPoint(x: 280, y: y(102)), NSPoint(x: 360, y: y(102)), NSPoint(x: 394, y: y(150)))
  let arc = NSBezierPath()
  arc.move(to: start)
  arc.curve(to: end, controlPoint1: c1, controlPoint2: c2)
  let back = atan2(c2.y - end.y, c2.x - end.x)
  let head = NSBezierPath()
  for side in [-1.0, 1.0] {
    let angle = back + side * .pi * 40 / 180
    head.move(to: end)
    head.line(to: NSPoint(x: end.x + 14 * cos(angle), y: end.y + 14 * sin(angle)))
  }
  for path in [arc, head] {
    path.lineWidth = 2.5
    path.lineCapStyle = .round
    path.lineJoinStyle = .round
    ink.withAlphaComponent(0.7).setStroke()
    path.stroke()
  }

  let label = NSAttributedString(string: "Drag Talari to Applications", attributes: [
    .font: NSFont.systemFont(ofSize: 15, weight: .regular),
    .foregroundColor: ink.withAlphaComponent(0.55),
  ])
  let width = label.size().width
  // Above 280: a Finder that shows its path and status bars everywhere covers the window's foot.
  label.draw(at: NSPoint(x: (size.width - width) / 2, y: y(266)))
}

for (scale, name) in [(1, "background.png"), (2, "background@2x.png")] {
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: Int(size.width) * scale, pixelsHigh: Int(size.height) * scale,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
    bytesPerRow: 0, bitsPerPixel: 0)!
  rep.size = size
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  draw()
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: out.appendingPathComponent(name))
  print("scripts/dmg/\(name)")
}
