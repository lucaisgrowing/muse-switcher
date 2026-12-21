#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Muse Switcher"
APP_DIR="$ROOT_DIR/dist/${APP_NAME}.app"
CONTENTS="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS/MacOS"
RES_DIR="$CONTENTS/Resources"

echo "[1/4] Running audit gate & building Web UI + Mobile PWA (Vite)..."
cd "$ROOT_DIR"
npm run audit:gate
npm run build:ui
npm run build:mobile

echo "[2/4] Rendering AppIcon.icns..."
swift "$ROOT_DIR/tools/render_icon.swift"
iconutil -c icns "$ROOT_DIR/icons/AppIcon.iconset" -o "$ROOT_DIR/icons/AppIcon.icns"

echo "[3/4] Compiling native macOS Swift binary..."
rm -rf "$APP_DIR"
mkdir -p "$MACOS_DIR" "$RES_DIR/ui" "$RES_DIR/mobile"

ARCH="$(uname -m)"
if [ "$ARCH" = "x86_64" ]; then
  SWIFT_TARGET="x86_64-apple-macosx14.0"
else
  SWIFT_TARGET="arm64-apple-macosx14.0"
fi

swiftc -O \
  -target "$SWIFT_TARGET" \
  -framework AppKit \
  -framework WebKit \
  -framework Network \
  -framework CryptoKit \
  -framework UniformTypeIdentifiers \
  -framework UserNotifications \
  "$ROOT_DIR/macos/Sources/Models.swift" \
  "$ROOT_DIR/macos/Sources/CookieAndCrypto.swift" \
  "$ROOT_DIR/macos/Sources/MuseScripts.swift" \
  "$ROOT_DIR/macos/Sources/ExternalTransport.swift" \
  "$ROOT_DIR/macos/Sources/GroupEngine.swift" \
  "$ROOT_DIR/macos/Sources/GroupThreadHelper.swift" \
  "$ROOT_DIR/macos/Sources/Updater.swift" \
  "$ROOT_DIR/macos/Sources/NativeHudToast.swift" \
  "$ROOT_DIR/macos/Sources/RelayService.swift" \
  "$ROOT_DIR/macos/Sources/RelayVaultService.swift" \
  "$ROOT_DIR/macos/Sources/UsageTracker.swift" \
  "$ROOT_DIR/macos/Sources/MuseCodeManager.swift" \
  "$ROOT_DIR/macos/Sources/MuseCodeProxy.swift" \
  "$ROOT_DIR/macos/Sources/McpGatewayService.swift" \
  "$ROOT_DIR/macos/Sources/LocalBridgeService.swift" \
  "$ROOT_DIR/macos/Sources/AppController.swift" \
  "$ROOT_DIR/macos/Sources/main.swift" \
  -o "$MACOS_DIR/MuseSwitcher"

echo "[4/4] Assembling ${APP_NAME}.app bundle..."
cp "$ROOT_DIR/macos/Info.plist" "$CONTENTS/Info.plist"
cp "$ROOT_DIR/icons/AppIcon.icns" "$RES_DIR/AppIcon.icns"
cp "$ROOT_DIR/icons/trayTemplate.png" "$RES_DIR/trayTemplate.png"
cp "$ROOT_DIR/icons/trayTemplate@2x.png" "$RES_DIR/trayTemplate@2x.png"
cp -R "$ROOT_DIR/dist-renderer/." "$RES_DIR/ui/"
cp -R "$ROOT_DIR/dist-mobile/." "$RES_DIR/mobile/"

codesign --force --deep --sign - "$APP_DIR" >/dev/null

APP_SIZE="$(du -sh "$APP_DIR" | awk '{print $1}')"
echo "Done: $APP_DIR ($APP_SIZE)"
