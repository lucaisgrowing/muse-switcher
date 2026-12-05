import AppKit
import QuartzCore

/// Floating native macOS frosted-glass HUD toast that sits ABOVE all WKWebViews
/// (including Muse's native WKWebView stage) so download & save feedback is always
/// unmistakably visible and actionable with a single click ("在访达中显示").
@MainActor
final class NativeHudToastView: NSView {
  enum Kind {
    case downloading
    case saved
    case error
  }

  private let glassView = NSVisualEffectView()
  private let iconView = NSImageView()
  private let titleLabel = NSTextField(labelWithString: "")
  private let subtitleLabel = NSTextField(labelWithString: "")
  private let actionButton = NSButton(title: "在访达中显示", target: nil, action: nil)
  private let closeButton = NSButton(title: "", target: nil, action: nil)

  private var actionURL: URL?
  private var dismissTask: Task<Void, Never>?
  private var isShowing = false

  override init(frame frameRect: NSRect) {
    super.init(frame: frameRect)
    setupUI()
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  private func setupUI() {
    wantsLayer = true
    layer?.masksToBounds = false
    shadow = NSShadow()
    layer?.shadowColor = NSColor.black.cgColor
    layer?.shadowOpacity = 0.20
    layer?.shadowRadius = 18
    layer?.shadowOffset = CGSize(width: 0, height: -6)
    alphaValue = 0
    isHidden = true

    glassView.material = .popover
    glassView.blendingMode = .withinWindow
    glassView.state = .active
    glassView.wantsLayer = true
    glassView.layer?.cornerRadius = 14
    glassView.layer?.masksToBounds = true
    glassView.layer?.borderWidth = 1
    glassView.layer?.borderColor = NSColor.separatorColor.withAlphaComponent(0.45).cgColor
    glassView.translatesAutoresizingMaskIntoConstraints = false
    addSubview(glassView)

    NSLayoutConstraint.activate([
      glassView.leadingAnchor.constraint(equalTo: leadingAnchor),
      glassView.trailingAnchor.constraint(equalTo: trailingAnchor),
      glassView.topAnchor.constraint(equalTo: topAnchor),
      glassView.bottomAnchor.constraint(equalTo: bottomAnchor),
    ])

    iconView.imageScaling = .scaleProportionallyDown
    iconView.translatesAutoresizingMaskIntoConstraints = false

    titleLabel.font = NSFont.systemFont(ofSize: 12.5, weight: .semibold)
    titleLabel.textColor = .labelColor
    titleLabel.lineBreakMode = .byTruncatingTail
    titleLabel.translatesAutoresizingMaskIntoConstraints = false

    subtitleLabel.font = NSFont.systemFont(ofSize: 11.5, weight: .regular)
    subtitleLabel.textColor = .secondaryLabelColor
    subtitleLabel.lineBreakMode = .byTruncatingMiddle
    subtitleLabel.translatesAutoresizingMaskIntoConstraints = false

    let textStack = NSStackView(views: [titleLabel, subtitleLabel])
    textStack.orientation = .vertical
    textStack.alignment = .leading
    textStack.spacing = 1.5
    textStack.translatesAutoresizingMaskIntoConstraints = false

    actionButton.bezelStyle = .inline
    actionButton.isBordered = false
    actionButton.wantsLayer = true
    actionButton.layer?.cornerRadius = 8
    actionButton.layer?.backgroundColor = NSColor.controlAccentColor.withAlphaComponent(0.14).cgColor
    actionButton.contentTintColor = .controlAccentColor
    actionButton.font = NSFont.systemFont(ofSize: 11.5, weight: .semibold)
    actionButton.target = self
    actionButton.action = #selector(handleActionClick)
    actionButton.translatesAutoresizingMaskIntoConstraints = false

    closeButton.isBordered = false
    closeButton.bezelStyle = .inline
    if let img = NSImage(systemSymbolName: "xmark", accessibilityDescription: "关闭") {
      let cfg = NSImage.SymbolConfiguration(pointSize: 10.5, weight: .semibold)
      closeButton.image = img.withSymbolConfiguration(cfg)
    } else {
      closeButton.title = "×"
    }
    closeButton.contentTintColor = .tertiaryLabelColor
    closeButton.target = self
    closeButton.action = #selector(handleCloseClick)
    closeButton.translatesAutoresizingMaskIntoConstraints = false

    glassView.addSubview(iconView)
    glassView.addSubview(textStack)
    glassView.addSubview(actionButton)
    glassView.addSubview(closeButton)

    NSLayoutConstraint.activate([
      iconView.leadingAnchor.constraint(equalTo: glassView.leadingAnchor, constant: 13),
      iconView.centerYAnchor.constraint(equalTo: glassView.centerYAnchor),
      iconView.widthAnchor.constraint(equalToConstant: 20),
      iconView.heightAnchor.constraint(equalToConstant: 20),

      textStack.leadingAnchor.constraint(equalTo: iconView.trailingAnchor, constant: 10),
      textStack.centerYAnchor.constraint(equalTo: glassView.centerYAnchor),
      textStack.widthAnchor.constraint(lessThanOrEqualToConstant: 290),

      actionButton.leadingAnchor.constraint(greaterThanOrEqualTo: textStack.trailingAnchor, constant: 12),
      actionButton.centerYAnchor.constraint(equalTo: glassView.centerYAnchor),
      actionButton.heightAnchor.constraint(equalToConstant: 26),
      actionButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 88),

      closeButton.leadingAnchor.constraint(equalTo: actionButton.trailingAnchor, constant: 6),
      closeButton.trailingAnchor.constraint(equalTo: glassView.trailingAnchor, constant: -10),
      closeButton.centerYAnchor.constraint(equalTo: glassView.centerYAnchor),
      closeButton.widthAnchor.constraint(equalToConstant: 22),
      closeButton.heightAnchor.constraint(equalToConstant: 22),
    ])
  }

  func show(kind: Kind, title: String, subtitle: String, revealURL: URL? = nil, autoDismissSeconds: Double? = 6.5, in container: NSView) {
    dismissTask?.cancel()
    dismissTask = nil

    actionURL = revealURL
    titleLabel.stringValue = title
    subtitleLabel.stringValue = subtitle
    subtitleLabel.isHidden = subtitle.isEmpty
    actionButton.isHidden = (revealURL == nil)

    let symbolName: String
    let tint: NSColor
    switch kind {
    case .downloading:
      symbolName = "arrow.down.circle.fill"
      tint = .controlAccentColor
    case .saved:
      symbolName = "checkmark.circle.fill"
      tint = NSColor(srgbRed: 0.055, green: 0.624, blue: 0.431, alpha: 1.0)
    case .error:
      symbolName = "exclamationmark.triangle.fill"
      tint = .systemRed
    }
    if let img = NSImage(systemSymbolName: symbolName, accessibilityDescription: nil) {
      let cfg = NSImage.SymbolConfiguration(pointSize: 17, weight: .semibold)
      iconView.image = img.withSymbolConfiguration(cfg)
      iconView.contentTintColor = tint
    }

    glassView.layer?.borderColor = NSColor.separatorColor.withAlphaComponent(0.45).cgColor

    // Always position at the very top of containerView's z-order (above all WKWebViews)
    if superview !== container {
      removeFromSuperview()
      container.addSubview(self, positioned: .above, relativeTo: nil)
    } else {
      container.addSubview(self, positioned: .above, relativeTo: nil)
    }

    let targetFrame = computeFrame(in: container.bounds)
    if !isShowing {
      isHidden = false
      frame = NSRect(x: targetFrame.origin.x, y: targetFrame.origin.y - 10, width: targetFrame.width, height: targetFrame.height)
      alphaValue = 0
      isShowing = true
      NSAnimationContext.runAnimationGroup { ctx in
        ctx.duration = 0.22
        ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.23, 1.0, 0.32, 1.0)
        self.animator().frame = targetFrame
        self.animator().alphaValue = 1
      }
    } else {
      NSAnimationContext.runAnimationGroup { ctx in
        ctx.duration = 0.16
        ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.23, 1.0, 0.32, 1.0)
        self.animator().frame = targetFrame
        self.animator().alphaValue = 1
      }
    }

    if let delay = autoDismissSeconds {
      let ns = UInt64(max(1.5, delay) * 1_000_000_000)
      dismissTask = Task { @MainActor [weak self] in
        try? await Task.sleep(nanoseconds: ns)
        guard let self, !Task.isCancelled else { return }
        self.dismiss()
      }
    }
  }

  func reposition(in container: NSView) {
    guard isShowing, !isHidden else { return }
    if superview === container {
      container.addSubview(self, positioned: .above, relativeTo: nil)
    }
    frame = computeFrame(in: container.bounds)
  }

  func dismiss() {
    dismissTask?.cancel()
    dismissTask = nil
    guard isShowing else { return }
    isShowing = false
    let targetY = frame.origin.y - 8
    NSAnimationContext.runAnimationGroup({ ctx in
      ctx.duration = 0.18
      ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.23, 1.0, 0.32, 1.0)
      self.animator().alphaValue = 0
      self.animator().frame = NSRect(x: self.frame.origin.x, y: targetY, width: self.frame.width, height: self.frame.height)
    }, completionHandler: { [weak self] in
      Task { @MainActor [weak self] in
        guard let self, !self.isShowing else { return }
        self.isHidden = true
      }
    })
  }

  private func computeFrame(in bounds: NSRect) -> NSRect {
    let hasAction = (actionURL != nil)
    let titleW = (titleLabel.stringValue as NSString).size(withAttributes: [.font: titleLabel.font!]).width
    let subW = (subtitleLabel.stringValue as NSString).size(withAttributes: [.font: subtitleLabel.font!]).width
    let textW = min(290, max(titleW, subW))
    let extraW: CGFloat = hasAction ? 176 : 82
    let w = min(max(260, textW + extraW), max(280, bounds.width - 48))
    let h: CGFloat = subtitleLabel.isHidden ? 44 : 52
    let x = round((bounds.width - w) / 2.0)
    let y: CGFloat = 22
    return NSRect(x: x, y: y, width: w, height: h)
  }

  @objc private func handleActionClick() {
    if let url = actionURL {
      if FileManager.default.fileExists(atPath: url.path) {
        NSWorkspace.shared.activateFileViewerSelecting([url])
      } else {
        NSWorkspace.shared.open(url.deletingLastPathComponent())
      }
    }
    dismiss()
  }

  @objc private func handleCloseClick() {
    dismiss()
  }
}
