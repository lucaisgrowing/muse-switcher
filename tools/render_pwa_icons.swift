#!/usr/bin/env swift
import AppKit
import CoreGraphics
import Foundation

let rootDir = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent().deletingLastPathComponent()
let mobilePubDir = rootDir.appendingPathComponent("src/mobile/public", isDirectory: true)
let docsDir = rootDir.appendingPathComponent("docs", isDirectory: true)
try? FileManager.default.createDirectory(at: mobilePubDir, withIntermediateDirectories: true)

func makeSquirclePath(_ rect: CGRect, cornerRadius: CGFloat) -> CGPath {
  CGPath(roundedRect: rect, cornerWidth: cornerRadius, cornerHeight: cornerRadius, transform: nil)
}

func drawMuseCursiveM(in ctx: CGContext, rect: CGRect, strokeColorTop: CGColor, strokeColorBottom: CGColor, lineWidth: CGFloat) {
  ctx.saveGState()
  func pt(_ nx: CGFloat, _ ny: CGFloat) -> CGPoint {
    CGPoint(x: rect.minX + nx * rect.width, y: rect.maxY - ny * rect.height)
  }

  let path = CGMutablePath()
  path.move(to: pt(0.08, 0.44))
  path.addCurve(to: pt(0.28, 0.14), control1: pt(0.14, 0.30), control2: pt(0.22, 0.14))
  path.addCurve(to: pt(0.23, 0.84), control1: pt(0.32, 0.14), control2: pt(0.22, 0.62))
  path.addCurve(to: pt(0.55, 0.21), control1: pt(0.27, 0.72), control2: pt(0.46, 0.21))
  path.addCurve(to: pt(0.51, 0.85), control1: pt(0.60, 0.21), control2: pt(0.50, 0.64))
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

func renderFullBleedPwaIcon(pixelSize: Int, roundedMask: Bool) -> Data {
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

  let fullRect = CGRect(x: 0, y: 0, width: s, height: s)
  if roundedMask {
    ctx.addPath(makeSquirclePath(fullRect, cornerRadius: s * 0.22))
    ctx.clip()
  }

  // Full-bleed rich royal-to-cobalt blue backdrop (looks super crisp on iOS Home Screen!)
  let bgGrad = CGGradient(
    colorsSpace: cs,
    colors: [
      CGColor(red: 0.03, green: 0.33, blue: 0.84, alpha: 1.0),
      CGColor(red: 0.14, green: 0.52, blue: 0.99, alpha: 1.0),
    ] as CFArray,
    locations: [0.0, 1.0]
  )!
  ctx.drawLinearGradient(
    bgGrad,
    start: CGPoint(x: 0, y: s),
    end: CGPoint(x: s, y: 0),
    options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
  )

  // Soft luminous radial highlight at top-left
  if let glow = CGGradient(
    colorsSpace: cs,
    colors: [
      CGColor(red: 0.52, green: 0.78, blue: 1.0, alpha: 0.42),
      CGColor(red: 0.52, green: 0.78, blue: 1.0, alpha: 0.0),
    ] as CFArray,
    locations: [0.0, 1.0]
  ) {
    ctx.drawRadialGradient(
      glow,
      startCenter: CGPoint(x: s * 0.22, y: s * 0.82),
      startRadius: 0,
      endCenter: CGPoint(x: s * 0.22, y: s * 0.82),
      endRadius: s * 0.72,
      options: []
    )
  }

  // Back stacked card (translucent ice-white)
  do {
    ctx.saveGState()
    ctx.translateBy(x: s * 0.555, y: s * 0.56)
    ctx.rotate(by: -0.11)
    let cardSize = s * 0.58
    let cardRect = CGRect(x: -cardSize / 2, y: -cardSize / 2, width: cardSize, height: cardSize)
    let path = makeSquirclePath(cardRect, cornerRadius: cardSize * 0.25)
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.02), blur: s * 0.06, color: CGColor(red: 0.01, green: 0.12, blue: 0.38, alpha: 0.32))
    ctx.beginPath()
    ctx.addPath(path)
    ctx.setFillColor(CGColor(red: 0.83, green: 0.92, blue: 1.0, alpha: 0.62))
    ctx.fillPath()
    ctx.restoreGState()
  }

  // Front primary warm-ivory card
  do {
    ctx.saveGState()
    ctx.translateBy(x: s * 0.47, y: s * 0.47)
    let cardSize = s * 0.62
    let cardRect = CGRect(x: -cardSize / 2, y: -cardSize / 2, width: cardSize, height: cardSize)
    let path = makeSquirclePath(cardRect, cornerRadius: cardSize * 0.25)
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.025), blur: s * 0.075, color: CGColor(red: 0.01, green: 0.12, blue: 0.36, alpha: 0.34))
    ctx.beginPath()
    ctx.addPath(path)
    ctx.setFillColor(CGColor(red: 1.0, green: 0.996, blue: 0.988, alpha: 1.0))
    ctx.fillPath()
    ctx.setShadow(offset: .zero, blur: 0, color: nil)

    // Subtle glossy rim
    ctx.addPath(path)
    ctx.setStrokeColor(CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.92))
    ctx.setLineWidth(max(1.0, s * 0.008))
    ctx.strokePath()

    // Signature handwritten cobalt-blue Muse 'm'
    let glyphRect = cardRect.insetBy(dx: cardSize * 0.16, dy: cardSize * 0.20)
    drawMuseCursiveM(
      in: ctx,
      rect: glyphRect,
      strokeColorTop: CGColor(red: 0.0, green: 0.34, blue: 0.84, alpha: 1.0),
      strokeColorBottom: CGColor(red: 0.12, green: 0.50, blue: 0.99, alpha: 1.0),
      lineWidth: cardSize * 0.115
    )
    ctx.restoreGState()
  }

  let img = ctx.makeImage()!
  let rep = NSBitmapImageRep(cgImage: img)
  return rep.representation(using: .png, properties: [:])!
}

let outputs: [(URL, Int, Bool)] = [
  (mobilePubDir.appendingPathComponent("apple-touch-icon.png"), 180, false),
  (mobilePubDir.appendingPathComponent("icon-192.png"), 192, false),
  (mobilePubDir.appendingPathComponent("icon-512.png"), 512, false),
  (docsDir.appendingPathComponent("apple-touch-icon.png"), 180, false),
  (docsDir.appendingPathComponent("favicon.png"), 64, true),
]

for (url, sz, rounded) in outputs {
  let data = renderFullBleedPwaIcon(pixelSize: sz, roundedMask: rounded)
  try data.write(to: url, options: .atomic)
  print("Rendered \(url.path) (\(sz)x\(sz))")
}
