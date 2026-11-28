import AppKit

MainActor.assumeIsolated {
  let app = NSApplication.shared
  app.setActivationPolicy(.regular)
  let delegate = AppController()
  app.delegate = delegate
  app.run()
}
