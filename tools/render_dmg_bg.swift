#!/usr/bin/env swift
import AppKit
import CoreGraphics
import Foundation

// Renders a crisp Retina (1320x840 px = 660x420 pt @2x) Muse Atelier DMG installer background.
let args = CommandLine.arguments
let outPath = args.count > 1 ? args[1] : "icons/dmg-bg.png"
let versionLabel = args.count > 2 ? args[2] : ""

let widthPt: CGFloat = 660
let heightPt: CGFloat = 420
let scale: CGFloat = 2
let pxW = Int(widthPt * scale)
let pxH = Int(heightPt * scale)

guard let rep = NSBitmapImageRep(
  bitmapDataPlanes: nil,
  pixelsWide: pxW,
  pixelsHigh: pxH,
  bitsPerSample: 8,
  samplesPerPixel: 4,
  hasAlpha: true,
  isPlanar: false,
  colorSpaceName: .deviceRGB,
  bytesPerRow: 0,
  bitsPerPixel: 0
) else {
  fputs("Failed to allocate bitmap\n", stderr)
  exit(1)
}
rep.size = NSSize(width: widthPt, height: heightPt)

NSGraphicsContext.saveGraphicsState()
guard let nsCtx = NSGraphicsContext(bitmapImageRep: rep) else {
  fputs("Failed to create graphics context\n", stderr)
  exit(1)
}
NSGraphicsContext.current = nsCtx
let ctx = nsCtx.cgContext
ctx.setAllowsAntialiasing(true)
ctx.setShouldAntialias(true)

// Flip to top-left coordinates (matching Finder icon positions!)
ctx.translateBy(x: 0, y: heightPt)
ctx.scaleBy(x: 1, y: -1)

let cs = CGColorSpaceCreateDeviceRGB()

// 1. Warm Muse Atelier ivory gradient background
let bgColors = [
  CGColor(colorSpace: cs, components: [0.973, 0.965, 0.945, 1.0])!,
  CGColor(colorSpace: cs, components: [0.941, 0.929, 0.898, 1.0])!,
] as CFArray
if let grad = CGGradient(colorsSpace: cs, colors: bgColors, locations: [0.0, 1.0]) {
  ctx.drawLinearGradient(grad, start: CGPoint(x: 0, y: 0), end: CGPoint(x: widthPt, y: heightPt), options: [])
}

// Soft cobalt ambient glow behind center arrow
let glowColors = [
  CGColor(colorSpace: cs, components: [0.0, 0.38, 0.92, 0.085])!,
  CGColor(colorSpace: cs, components: [0.0, 0.38, 0.92, 0.0])!,
] as CFArray
if let rGrad = CGGradient(colorsSpace: cs, colors: glowColors, locations: [0.0, 1.0]) {
  ctx.drawRadialGradient(
    rGrad,
    startCenter: CGPoint(x: widthPt * 0.5, y: 205),
    startRadius: 0,
    endCenter: CGPoint(x: widthPt * 0.5, y: 205),
    endRadius: 230,
    options: []
  )
}

// 2. Architectural fine dot-matrix grid
ctx.setFillColor(CGColor(colorSpace: cs, components: [0.45, 0.43, 0.39, 0.14])!)
var gx: CGFloat = 20
while gx < widthPt {
  var gy: CGFloat = 20
  while gy < heightPt {
    ctx.fillEllipse(in: CGRect(x: gx - 0.8, y: gy - 0.8, width: 1.6, height: 1.6))
    gy += 20
  }
  gx += 20
}

// 3. Top header pill ("Muse Switcher · macOS Native")
let pillW: CGFloat = versionLabel.isEmpty ? 210 : 254
let pillH: CGFloat = 30
let pillRect = CGRect(x: (widthPt - pillW) / 2, y: 30, width: pillW, height: pillH)
let pillPath = CGPath(roundedRect: pillRect, cornerWidth: 15, cornerHeight: 15, transform: nil)
ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -2), blur: 8, color: CGColor(colorSpace: cs, components: [0.08, 0.1, 0.16, 0.07])!)
ctx.setFillColor(CGColor(colorSpace: cs, components: [1.0, 0.996, 0.988, 0.96])!)
ctx.addPath(pillPath)
ctx.fillPath()
ctx.restoreGState()
ctx.setStrokeColor(CGColor(colorSpace: cs, components: [0.85, 0.82, 0.77, 1.0])!)
ctx.setLineWidth(1.0)
ctx.addPath(pillPath)
ctx.strokePath()

// Small cursive 'm' emblem inside header pill
let mBox = CGRect(x: pillRect.minX + 13, y: pillRect.minY + 8, width: 18, height: 14)
let mPath = CGMutablePath()
mPath.move(to: CGPoint(x: mBox.minX + 0.5, y: mBox.minY + 9.5))
mPath.addCurve(to: CGPoint(x: mBox.minX + 4.5, y: mBox.minY + 2.0), control1: CGPoint(x: mBox.minX + 1.8, y: mBox.minY + 5.0), control2: CGPoint(x: mBox.minX + 3.2, y: mBox.minY + 2.0))
mPath.addCurve(to: CGPoint(x: mBox.minX + 3.5, y: mBox.minY + 12.0), control1: CGPoint(x: mBox.minX + 5.4, y: mBox.minY + 2.0), control2: CGPoint(x: mBox.minX + 3.2, y: mBox.minY + 9.5))
mPath.addCurve(to: CGPoint(x: mBox.minX + 9.6, y: mBox.minY + 3.0), control1: CGPoint(x: mBox.minX + 4.8, y: mBox.minY + 9.0), control2: CGPoint(x: mBox.minX + 7.8, y: mBox.minY + 3.0))
mPath.addCurve(to: CGPoint(x: mBox.minX + 8.6, y: mBox.minY + 12.0), control1: CGPoint(x: mBox.minX + 10.6, y: mBox.minY + 3.0), control2: CGPoint(x: mBox.minX + 8.3, y: mBox.minY + 9.5))
mPath.addCurve(to: CGPoint(x: mBox.minX + 14.2, y: mBox.minY + 4.4), control1: CGPoint(x: mBox.minX + 9.8, y: mBox.minY + 9.2), control2: CGPoint(x: mBox.minX + 12.6, y: mBox.minY + 4.4))
mPath.addCurve(to: CGPoint(x: mBox.minX + 13.6, y: mBox.minY + 11.8), control1: CGPoint(x: mBox.minX + 15.2, y: mBox.minY + 4.4), control2: CGPoint(x: mBox.minX + 13.2, y: mBox.minY + 9.8))
mPath.addCurve(to: CGPoint(x: mBox.minX + 17.5, y: mBox.minY + 8.2), control1: CGPoint(x: mBox.minX + 14.3, y: mBox.minY + 12.6), control2: CGPoint(x: mBox.minX + 16.2, y: mBox.minY + 10.2))
ctx.addPath(mPath)
ctx.setStrokeColor(CGColor(colorSpace: cs, components: [0.0, 0.345, 0.84, 1.0])!)
ctx.setLineWidth(2.1)
ctx.setLineCap(.round)
ctx.setLineJoin(.round)
ctx.strokePath()

// Helper for drawing upright text inside our top-left flipped CGContext
func drawCenteredText(_ text: String, at center: CGPoint, font: NSFont, color: NSColor) {
  let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
  let str = NSAttributedString(string: text, attributes: attrs)
  let sz = str.size()
  ctx.saveGState()
  ctx.translateBy(x: center.x, y: center.y)
  ctx.scaleBy(x: 1, y: -1)
  str.draw(at: NSPoint(x: -sz.width / 2, y: -sz.height / 2))
  ctx.restoreGState()
}

let titleText = versionLabel.isEmpty ? "Muse Switcher · macOS" : "Muse Switcher  v\(versionLabel)"
drawCenteredText(
  titleText,
  at: CGPoint(x: pillRect.midX + 12, y: pillRect.midY),
  font: NSFont.systemFont(ofSize: 13.5, weight: .bold),
  color: NSColor(calibratedRed: 0.08, green: 0.10, blue: 0.14, alpha: 1.0)
)

// 4. Sculpted icon pedestals (left: App at x=180, right: Applications at x=480, y=206)
func drawPedestal(center: CGPoint, dashed: Bool) {
  let box = CGRect(x: center.x - 76, y: center.y - 74, width: 152, height: 156)
  let path = CGPath(roundedRect: box, cornerWidth: 24, cornerHeight: 24, transform: nil)
  ctx.saveGState()
  ctx.setShadow(offset: CGSize(width: 0, height: -4), blur: 16, color: CGColor(colorSpace: cs, components: [0.08, 0.12, 0.22, 0.065])!)
  ctx.setFillColor(
    dashed
      ? CGColor(colorSpace: cs, components: [0.0, 0.35, 0.84, 0.045])!
      : CGColor(colorSpace: cs, components: [1.0, 0.996, 0.988, 0.88])!
  )
  ctx.addPath(path)
  ctx.fillPath()
  ctx.restoreGState()

  ctx.saveGState()
  if dashed {
    ctx.setStrokeColor(CGColor(colorSpace: cs, components: [0.0, 0.38, 0.88, 0.38])!)
    ctx.setLineWidth(1.6)
    ctx.setLineDash(phase: 0, lengths: [6, 5])
  } else {
    ctx.setStrokeColor(CGColor(colorSpace: cs, components: [0.85, 0.82, 0.77, 0.95])!)
    ctx.setLineWidth(1.2)
  }
  ctx.addPath(path)
  ctx.strokePath()
  ctx.restoreGState()
}

drawPedestal(center: CGPoint(x: 180, y: 206), dashed: false)
drawPedestal(center: CGPoint(x: 480, y: 206), dashed: true)

// 5. Sleek cobalt-blue curved arrow with mathematically tangent-aligned symmetric arrowhead
let p0 = CGPoint(x: 276, y: 208)
let c1 = CGPoint(x: 306, y: 186)
let c2 = CGPoint(x: 354, y: 186)
let p3 = CGPoint(x: 384, y: 208)

let arrowPath = CGMutablePath()
arrowPath.move(to: p0)
arrowPath.addCurve(to: p3, control1: c1, control2: c2)

let tangent = atan2(p3.y - c2.y, p3.x - c2.x)
let wingLen: CGFloat = 13.5
let wingSpread: CGFloat = 2.46 // ~141 deg from forward tangent (39 deg back on each side)
let w1 = CGPoint(x: p3.x + cos(tangent + wingSpread) * wingLen, y: p3.y + sin(tangent + wingSpread) * wingLen)
let w2 = CGPoint(x: p3.x + cos(tangent - wingSpread) * wingLen, y: p3.y + sin(tangent - wingSpread) * wingLen)

let head = CGMutablePath()
head.move(to: w1)
head.addLine(to: p3)
head.addLine(to: w2)

ctx.saveGState()
ctx.setStrokeColor(CGColor(colorSpace: cs, components: [0.0, 0.38, 0.89, 0.94])!)
ctx.setLineWidth(3.2)
ctx.setLineCap(.round)
ctx.setLineJoin(.round)
ctx.addPath(arrowPath)
ctx.strokePath()
ctx.addPath(head)
ctx.strokePath()
ctx.restoreGState()

// Small badge above arrow
drawCenteredText(
  "拖入安装",
  at: CGPoint(x: 330, y: 168),
  font: NSFont.systemFont(ofSize: 12, weight: .semibold),
  color: NSColor(calibratedRed: 0.0, green: 0.35, blue: 0.84, alpha: 0.95)
)

// 6. Crisp footer instruction
drawCenteredText(
  "将左侧 Muse Switcher 拖入右侧「应用程序」即可完成安装",
  at: CGPoint(x: widthPt / 2, y: 344),
  font: NSFont.systemFont(ofSize: 13.5, weight: .medium),
  color: NSColor(calibratedRed: 0.22, green: 0.26, blue: 0.34, alpha: 0.95)
)
drawCenteredText(
  "Drag Muse Switcher into Applications to install",
  at: CGPoint(x: widthPt / 2, y: 366),
  font: NSFont.systemFont(ofSize: 11.5, weight: .regular),
  color: NSColor(calibratedRed: 0.42, green: 0.46, blue: 0.54, alpha: 0.85)
)

NSGraphicsContext.restoreGraphicsState()

guard let pngData = rep.representation(using: .png, properties: [:]) else {
  fputs("Failed to encode PNG\n", stderr)
  exit(1)
}
let outUrl = URL(fileURLWithPath: outPath)
try FileManager.default.createDirectory(at: outUrl.deletingLastPathComponent(), withIntermediateDirectories: true)
try pngData.write(to: outUrl)
print("Rendered DMG background: \(outPath) (\(pxW)x\(pxH))")
