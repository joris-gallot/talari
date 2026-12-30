// A desktop for scripts/demo-video.sh: the first picture given, filling every screen, over the windows already open and
// under the app the video films, which opens after it. On SIGUSR1 it fades to the second picture; on SIGTERM it quits.
//
// It first prints the screens in ffmpeg's order (avfoundation's "Capture screen <index>"), one per line:
// `screen <index> <x> <y> <width> <height> <scale>`, in global points from the main screen's top left.
import AppKit

let picture = NSImage(contentsOfFile: CommandLine.arguments[1])!
let next = NSImage(contentsOfFile: CommandLine.arguments[2])!
let app = NSApplication.shared
app.setActivationPolicy(.accessory)

var count: UInt32 = 0
CGGetActiveDisplayList(0, nil, &count)
var displays = [CGDirectDisplayID](repeating: 0, count: Int(count))
CGGetActiveDisplayList(count, &displays, &count)
for (index, display) in displays.enumerated() {
  let bounds = CGDisplayBounds(display)
  let scale = CGDisplayCopyDisplayMode(display)!.pixelWidth / Int(bounds.width)
  print("screen \(index) \(Int(bounds.minX)) \(Int(bounds.minY)) \(Int(bounds.width)) \(Int(bounds.height)) \(scale)")
}
fflush(stdout)

var windows: [NSWindow] = []
for screen in NSScreen.screens {
  let window = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false, screen: screen)
  window.setFrame(screen.frame, display: false)
  window.isOpaque = true
  window.hasShadow = false
  window.ignoresMouseEvents = true
  window.collectionBehavior = [.canJoinAllSpaces, .stationary]
  let view = NSView(frame: NSRect(origin: .zero, size: screen.frame.size))
  view.wantsLayer = true
  view.layer!.contents = picture
  view.layer!.contentsGravity = .resizeAspectFill
  window.contentView = view
  window.orderFrontRegardless()
  windows.append(window)
}

signal(SIGUSR1, SIG_IGN)
let change = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
change.setEventHandler {
  for window in windows {
    let layer = window.contentView!.layer!
    let fade = CATransition()
    fade.type = .fade
    fade.duration = 1.2
    layer.add(fade, forKey: "contents")
    layer.contents = next
  }
}
change.resume()

signal(SIGTERM, SIG_IGN)
let stop = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
stop.setEventHandler { app.terminate(nil) }
stop.resume()
app.run()
