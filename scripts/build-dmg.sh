#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NO_REBUILD=0
if [ "${1:-}" = "--no-rebuild" ]; then
  NO_REBUILD=1
  shift
fi
APP_PATH="${1:-$ROOT_DIR/dist/Muse Switcher.app}"
VER="${2:-$(node -p "require('$ROOT_DIR/package.json').version")}"
ARCH="$(uname -m)"
OUT_DMG="${3:-$ROOT_DIR/dist/release-${VER}/Muse-Switcher-${VER}-macOS-${ARCH}.dmg}"
VOL_NAME="Muse Switcher"

if [ "$NO_REBUILD" -eq 0 ] && [ "$APP_PATH" = "$ROOT_DIR/dist/Muse Switcher.app" ]; then
  echo "[build:dmg] Rebuilding fresh macOS app bundle first (pass --no-rebuild to skip)..."
  bash "$ROOT_DIR/scripts/build-app.sh"
fi

if [ ! -d "$APP_PATH" ]; then
  echo "App bundle not found: $APP_PATH" >&2
  exit 1
fi

PLIST_VER="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP_PATH/Contents/Info.plist" 2>/dev/null || true)"
if [ "$PLIST_VER" != "$VER" ]; then
  echo "Version mismatch: Info.plist inside $APP_PATH has '$PLIST_VER', expected '$VER'" >&2
  exit 1
fi

mkdir -p "$(dirname "$OUT_DMG")"

BG_PNG="$ROOT_DIR/icons/dmg-bg.png"
swift "$ROOT_DIR/tools/render_dmg_bg.swift" "$BG_PNG" "$VER"

WORK_DIR="$(mktemp -d)"
STAGE_DIR="$WORK_DIR/stage"
RW_DMG="$WORK_DIR/rw.dmg"
MOUNT_DIR=""

cleanup() {
  if [ -n "$MOUNT_DIR" ] && [ -d "$MOUNT_DIR" ]; then
    hdiutil detach "$MOUNT_DIR" -quiet || hdiutil detach "$MOUNT_DIR" -force -quiet || true
  fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

mkdir -p "$STAGE_DIR/.background"
cp -R "$APP_PATH" "$STAGE_DIR/Muse Switcher.app"
ln -s /Applications "$STAGE_DIR/Applications"
cp "$BG_PNG" "$STAGE_DIR/.background/bg.png"
if [ -f "$ROOT_DIR/icons/AppIcon.icns" ]; then
  cp "$ROOT_DIR/icons/AppIcon.icns" "$STAGE_DIR/.VolumeIcon.icns"
fi

# Create temporary read-write DMG with extra headroom for .DS_Store & icon metadata
hdiutil create -volname "$VOL_NAME" -srcfolder "$STAGE_DIR" -ov -format UDRW -size 32m "$RW_DMG" >/dev/null

MOUNT_DIR="$(hdiutil attach -readwrite -noverify -noautoopen "$RW_DMG" | awk -F'\t' '/\/Volumes\// {print $NF; exit}')"
if [ -z "$MOUNT_DIR" ]; then
  echo "Failed to mount temporary DMG" >&2
  exit 1
fi

# Set custom volume icon flag if SetFile is available
if command -v SetFile >/dev/null 2>&1 && [ -f "$MOUNT_DIR/.VolumeIcon.icns" ]; then
  SetFile -c icnC "$MOUNT_DIR/.VolumeIcon.icns" || true
  SetFile -a C "$MOUNT_DIR" || true
fi

# Style the Finder window (660x420 with Muse Atelier background & exact pedestal alignment)
VOL_BASENAME="$(basename "$MOUNT_DIR")"
osascript <<EOF || true
tell application "Finder"
  tell disk "$VOL_BASENAME"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set bounds of container window to {240, 180, 900, 600}
    set viewOptions to the icon view options of container window
    set arrangement of viewOptions to not arranged
    set icon size of viewOptions to 104
    set text size of viewOptions to 13
    set background picture of viewOptions to file ".background:bg.png"
    set position of item "Muse Switcher.app" of container window to {180, 198}
    set position of item "Applications" of container window to {480, 198}
    close
    open
    update without registering applications
    delay 1
    close
  end tell
end tell
EOF

sync
hdiutil detach "$MOUNT_DIR" -quiet || hdiutil detach "$MOUNT_DIR" -force -quiet
MOUNT_DIR=""

rm -f "$OUT_DMG"
hdiutil convert "$RW_DMG" -format UDZO -imagekey zlib-level=9 -o "$OUT_DMG" >/dev/null
echo "Built branded DMG: $OUT_DMG ($(du -sh "$OUT_DMG" | awk '{print $1}'))"

# Also build macOS .zip bundle required by in-app auto-updater
OUT_ZIP="$(dirname "$OUT_DMG")/Muse-Switcher-${VER}-macOS-${ARCH}.zip"
rm -f "$OUT_ZIP"
ditto -c -k --sequesterRsrc --keepParent "$APP_PATH" "$OUT_ZIP"
echo "Built updater ZIP: $OUT_ZIP ($(du -sh "$OUT_ZIP" | awk '{print $1}'))"

# Generate SHA-256 checksums for both DMG and updater ZIP
(
  cd "$(dirname "$OUT_DMG")"
  shasum -a 256 "$(basename "$OUT_DMG")" > "$(basename "$OUT_DMG").sha256"
  shasum -a 256 "$(basename "$OUT_ZIP")" > "$(basename "$OUT_ZIP").sha256"
)
echo "Generated SHA-256 checksums for DMG & ZIP."
