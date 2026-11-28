#!/usr/bin/env swift
import AppKit
import CoreGraphics
import Foundation

// Renders the Muse Switcher App Icon:
// 3 stacked warm-ivory Muse squircle cards with subtle depth shadows & Meta cobalt-blue handwritten cursive 'm'.

let rootDir = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent().deletingLastPathComponent()
let iconsDir = rootDir.appendingPathComponent("icons", isDirectory: true)
let iconsetDir = iconsDir.appendingPathComponent("AppIcon.iconset", isDirectory: true)
try? FileManager.default.createDirectory(at: iconsetDir, withIntermediateDirectories: true)

func makeSquirclePath(_ rect: CGRect, cornerRadius: CGFloat) -> CGPath {
  CGPath(roundedRect: rect, cornerWidth: cornerRadius, cornerHeight: cornerRadius, transform: nil)
}

func drawMuseCursiveM(in ctx: CGContext, rect: CGRect, strokeColorTop: CGColor, strokeColorBottom: CGColor, lineWidth: CGFloat, alpha: CGFloat = 1.0) {
  ctx.saveGState()
  ctx.setAlpha(alpha)

  // Normalized coordinates matching the authentic handwritten Meta Muse cursive 'm':
  // Starts mid-left going up-right into peak 1, swoops down-left to valley 1,
  // up-right to peak 2, down-left to valley 2, up-right to peak 3, down-left to valley 3, and flicks up-right!
  func pt(_ nx: CGFloat, _ ny: CGFloat) -> CGPoint {
    // Flip Y so ny=0 is top, ny=1 is bottom (standard visual coordinates)
    CGPoint(x: rect.minX + nx * rect.width, y: rect.maxY - ny * rect.height)
  }

  let path = CGMutablePath()
  path.move(to: pt(0.08, 0.44))
  // First arch
  path.addCurve(to: pt(0.28, 0.14), control1: pt(0.14, 0.30), control2: pt(0.22, 0.14))
  path.addCurve(to: pt(0.23, 0.84), control1: pt(0.32, 0.14), control2: pt(0.22, 0.62))
  // Second arch
  path.addCurve(to: pt(0.55, 0.21), control1: pt(0.27, 0.72), control2: pt(0.46, 0.21))
  path.addCurve(to: pt(0.51, 0.85), control1: pt(0.60, 0.21), control2: pt(0.50, 0.64))
  // Third arch + playful upward tail flick
  path.addCurve(to: pt(0.79, 0.31), control1: pt(0.55, 0.72), control2: pt(0.72, 0.31))
  path.addCurve(to: pt(0.76, 0.84), control1: pt(0.84, 0.31), control2: pt(0.73, 0.68))
  path.addCurve(to: pt(0.95, 0.60), control1: pt(0.79, 0.88), control2: pt(0.89, 0.72))

  let stroked = path.copy(strokingWithWidth: lineWidth, lineCap: .round, lineJoin: .round, miterLimit: 4)
  ctx.addPath(stroked)
  ctx.clip()

  let cs = CGColorSpaceCreateDeviceRGB()
  let grad = CGGradient(colorsSpace: cs, colors: [strokeColorTop, strokeColorBottom] as CFArray, locations: [0.0, 1.0])!
  ctx.drawLinearGradient(
    grad,
    start: CGPoint(x: rect.minX, y: rect.maxY),
    end: CGPoint(x: rect.maxX, y: rect.minY),
    options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
  )
  ctx.restoreGState()
}

func renderAppIcon(pixelSize: Int) -> Data {
  let s = CGFloat(pixelSize)
  let cs = CGColorSpaceCreateDeviceRGB()
  let ctx = CGContext(
    data: nil,
    width: pixelSize,
    height: pixelSize,
    bitsPerComponent: 8,
    bytesPerRow: pixelSize * 4,
    space: cs,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  ctx.setAllowsAntialiasing(true)
  ctx.setShouldAntialias(true)
  ctx.interpolationQuality = .high

  // 1. Back card (#3) — soft cobalt-tinted card fanned to top-right (multi-account stack)
  do {
    ctx.saveGState()
    ctx.translateBy(x: s * 0.56, y: s * 0.58)
    ctx.rotate(by: -0.105)
    let cardSize = s * 0.68
    let cardRect = CGRect(x: -cardSize / 2, y: -cardSize / 2, width: cardSize, height: cardSize)
    let path = makeSquirclePath(cardRect, cornerRadius: cardSize * 0.24)
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.015), blur: s * 0.045, color: CGColor(red: 0.04, green: 0.14, blue: 0.42, alpha: 0.22))
    ctx.beginPath()
    ctx.addPath(path)
    ctx.setFillColor(CGColor(red: 0.84, green: 0.91, blue: 1.0, alpha: 1.0))
    ctx.fillPath()
    // Subtle gradient sheen
    ctx.saveGState()
    ctx.addPath(path)
    ctx.clip()
    let g = CGGradient(colorsSpace: cs, colors: [
      CGColor(red: 0.05, green: 0.42, blue: 0.96, alpha: 0.95),
      CGColor(red: 0.22, green: 0.58, blue: 1.0, alpha: 0.92),
    ] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(g, start: CGPoint(x: cardRect.minX, y: cardRect.maxY), end: CGPoint(x: cardRect.maxX, y: cardRect.minY), options: [])
    ctx.restoreGState()
    ctx.restoreGState()
  }

  // 2. Middle card (#2) — soft sky-pearl card fanned slightly right/up
  do {
    ctx.saveGState()
    ctx.translateBy(x: s * 0.51, y: s * 0.525)
    ctx.rotate(by: -0.045)
    let cardSize = s * 0.70
    let cardRect = CGRect(x: -cardSize / 2, y: -cardSize / 2, width: cardSize, height: cardSize)
    let path = makeSquirclePath(cardRect, cornerRadius: cardSize * 0.24)
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.018), blur: s * 0.05, color: CGColor(red: 0.04, green: 0.12, blue: 0.32, alpha: 0.2))
    ctx.beginPath()
    ctx.addPath(path)
    ctx.setFillColor(CGColor(red: 0.91, green: 0.95, blue: 1.0, alpha: 1.0))
    ctx.fillPath()
    ctx.setShadow(offset: .zero, blur: 0, color: nil)
    ctx.addPath(path)
    ctx.setStrokeColor(CGColor(red: 0.72, green: 0.84, blue: 0.99, alpha: 0.75))
    ctx.setLineWidth(max(1.0, s * 0.008))
    ctx.strokePath()
    ctx.restoreGState()
  }

  // 3. Front primary Muse card (#1) — warm ivory squircle card matching official Muse icon
  do {
    ctx.saveGState()
    ctx.translateBy(x: s * 0.455, y: s * 0.455)
    let cardSize = s * 0.72
    let cardRect = CGRect(x: -cardSize / 2, y: -cardSize / 2, width: cardSize, height: cardSize)
    let path = makeSquirclePath(cardRect, cornerRadius: cardSize * 0.24)
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.022), blur: s * 0.06, color: CGColor(red: 0.05, green: 0.10, blue: 0.26, alpha: 0.24))
    ctx.beginPath()
    ctx.addPath(path)
    ctx.setFillColor(CGColor(red: 0.988, green: 0.980, blue: 0.968, alpha: 1.0))
    ctx.fillPath()

    // Subtle ivory top-to-bottom lighting & delicate rim
    ctx.saveGState()
    ctx.addPath(path)
    ctx.clip()
    let g = CGGradient(colorsSpace: cs, colors: [
      CGColor(red: 1.0, green: 0.996, blue: 0.99, alpha: 1.0),
      CGColor(red: 0.968, green: 0.958, blue: 0.945, alpha: 1.0),
    ] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: cardRect.maxY), end: CGPoint(x: 0, y: cardRect.minY), options: [])
    ctx.restoreGState()

    ctx.setShadow(offset: .zero, blur: 0, color: nil)
    ctx.addPath(path)
    ctx.setStrokeColor(CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.9))
    ctx.setLineWidth(max(1.0, s * 0.01))
    ctx.strokePath()

    // Handwritten cursive blue 'm' — with soft layered echo behind for the "stacked Muse accounts" feel!
    let mBox = CGRect(x: -cardSize * 0.30, y: -cardSize * 0.23, width: cardSize * 0.60, height: cardSize * 0.45)
    let echoBox = mBox.offsetBy(dx: cardSize * 0.055, dy: cardSize * 0.045)
    drawMuseCursiveM(
      in: ctx,
      rect: echoBox,
      strokeColorTop: CGColor(red: 0.35, green: 0.68, blue: 1.0, alpha: 1.0),
      strokeColorBottom: CGColor(red: 0.20, green: 0.52, blue: 0.98, alpha: 1.0),
      lineWidth: cardSize * 0.088,
      alpha: 0.24
    )
    drawMuseCursiveM(
      in: ctx,
      rect: mBox,
      strokeColorTop: CGColor(red: 0.00, green: 0.36, blue: 0.92, alpha: 1.0),
      strokeColorBottom: CGColor(red: 0.08, green: 0.54, blue: 1.00, alpha: 1.0),
      lineWidth: cardSize * 0.094,
      alpha: 1.0
    )
    ctx.restoreGState()
  }

  let cgImg = ctx.makeImage()!
  let rep = NSBitmapImageRep(cgImage: cgImg)
  return rep.representation(using: .png, properties: [:])!
}

func renderTrayIcon(pixelSize: Int) -> Data {
  let s = CGFloat(pixelSize)
  let cs = CGColorSpaceCreateDeviceRGB()
  let ctx = CGContext(
    data: nil, width: pixelSize, height: pixelSize,
    bitsPerComponent: 8, bytesPerRow: pixelSize * 4,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  ctx.setAllowsAntialiasing(true)
  ctx.setShouldAntialias(true)
  let box = CGRect(x: s * (1.6 / 18.0), y: s * (3.8 / 18.0), width: s * (14.8 / 18.0), height: s * (10.4 / 18.0))
  func pt(_ nx: CGFloat, _ ny: CGFloat) -> CGPoint {
    CGPoint(x: box.minX + nx * box.width, y: box.maxY - ny * box.height)
  }
  let path = CGMutablePath()
  path.move(to: pt(0.03, 0.42))
  path.addCurve(to: pt(0.22, 0.12), control1: pt(0.08, 0.25), control2: pt(0.16, 0.12))
  path.addCurve(to: pt(0.16, 0.86), control1: pt(0.26, 0.12), control2: pt(0.17, 0.62))
  path.addCurve(to: pt(0.51, 0.17), control1: pt(0.22, 0.66), control2: pt(0.41, 0.17))
  path.addCurve(to: pt(0.45, 0.86), control1: pt(0.56, 0.17), control2: pt(0.46, 0.64))
  path.addCurve(to: pt(0.79, 0.26), control1: pt(0.51, 0.66), control2: pt(0.70, 0.26))
  path.addCurve(to: pt(0.75, 0.84), control1: pt(0.84, 0.26), control2: pt(0.73, 0.68))
  path.addCurve(to: pt(0.97, 0.56), control1: pt(0.78, 0.90), control2: pt(0.90, 0.72))

  ctx.addPath(path)
  ctx.setStrokeColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
  ctx.setLineWidth(s * (1.65 / 18.0))
  ctx.setLineCap(.round)
  ctx.setLineJoin(.round)
  ctx.strokePath()
  let cgImg = ctx.makeImage()!
  return NSBitmapImageRep(cgImage: cgImg).representation(using: .png, properties: [:])!
}

// Generate all required macOS iconset sizes + standard PNGs
let iconsetSpecs: [(String, Int)] = [
  ("icon_16x16.png", 16),
  ("icon_16x16@2x.png", 32),
  ("icon_32x32.png", 32),
  ("icon_32x32@2x.png", 64),
  ("icon_128x128.png", 128),
  ("icon_128x128@2x.png", 256),
  ("icon_256x256.png", 256),
  ("icon_256x256@2x.png", 512),
  ("icon_512x512.png", 512),
  ("icon_512x512@2x.png", 1024),
]

var cache: [Int: Data] = [:]
for (name, px) in iconsetSpecs {
  let data = cache[px] ?? renderAppIcon(pixelSize: px)
  cache[px] = data
  try data.write(to: iconsetDir.appendingPathComponent(name))
}
for px in [16, 32, 48, 128, 256, 512] {
  let data = cache[px] ?? renderAppIcon(pixelSize: px)
  try data.write(to: iconsDir.appendingPathComponent("icon\(px).png"))
}
try renderTrayIcon(pixelSize: 18).write(to: iconsDir.appendingPathComponent("trayTemplate.png"))
try renderTrayIcon(pixelSize: 36).write(to: iconsDir.appendingPathComponent("trayTemplate@2x.png"))
print("Rendered stacked Muse Switcher icons into \(iconsDir.path)")
