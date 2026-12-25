#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Avizaa DPP — Local Flutter Mobile Launcher (iOS Simulator / Android Emulator)
# Works cleanly from an external hard disk on Apple Silicon / Intel macOS.
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$ROOT_DIR/mobile"
TOOLS_DIR="$ROOT_DIR/.tools"
PORTABLE_FLUTTER_DIR="$TOOLS_DIR/flutter"
export PUB_CACHE="$TOOLS_DIR/pub-cache"

echo "=== Avizaa DPP — Local Flutter Mobile Launcher ==="
echo "Project path: $MOBILE_DIR"

# 1. Locate Flutter (system PATH or portable .tools/flutter on external disk)
if [[ -x "$PORTABLE_FLUTTER_DIR/bin/flutter" ]]; then
  export PATH="$PORTABLE_FLUTTER_DIR/bin:$PATH"
fi

if ! command -v flutter >/dev/null 2>&1; then
  if [[ "${1:-}" == "--install-portable" ]]; then
    echo "Installing Flutter SDK (stable) onto external disk at $PORTABLE_FLUTTER_DIR ..."
    mkdir -p "$TOOLS_DIR"
    git clone --depth 1 -b stable https://github.com/flutter/flutter.git "$PORTABLE_FLUTTER_DIR"
    export PATH="$PORTABLE_FLUTTER_DIR/bin:$PATH"
  else
    echo ""
    echo "Error: Flutter SDK is not installed yet."
    echo "Option A (recommended on external hard disk): run:"
    echo "  ./start-mobile-local.sh --install-portable"
    echo "Option B (Homebrew on internal disk): run:"
    echo "  brew install --cask flutter"
    exit 1
  fi
fi

echo "Using Flutter: $(which flutter)"
flutter --version | head -n 2

# 2. Check if local backend is reachable on port 3001
if ! curl -sf http://localhost:3001/health >/dev/null 2>&1; then
  echo ""
  echo "Note: Local backend is not running on http://localhost:3001 yet."
  echo "Keep ./auto-sync-local.sh or ./start-local.sh running in another terminal!"
fi

# 3. Ensure at least one Simulator / Emulator is booted on macOS
if [[ "$(uname -s)" == "Darwin" ]]; then
  if ! flutter devices 2>/dev/null | grep -qiE "simulator|emulator|iphone|android"; then
    if command -v open >/dev/null 2>&1 && [[ -d "/Applications/Xcode.app" ]]; then
      echo "Booting iOS Simulator..."
      open -a Simulator || true
      sleep 4
    else
      echo "Checking Android Emulators..."
      EMU_ID="$(flutter emulators 2>/dev/null | awk -F'•' 'NF>=2 && $1 !~ /Id|To run/ {gsub(/^[ \t]+|[ \t]+$/, "", $1); print $1; exit}')"
      if [[ -n "$EMU_ID" ]]; then
        echo "Launching Android Emulator: $EMU_ID ..."
        flutter emulators --launch "$EMU_ID" || true
        sleep 6
      fi
    fi
  fi
fi

# 4. Install Dart packages & run on selected simulator/emulator
cd "$MOBILE_DIR"
mkdir -p "$PUB_CACHE"
flutter pub get

echo ""
echo "Available devices:"
flutter devices
echo ""
echo "Starting Avizaa DPP Mobile App..."
echo "(iOS Simulator auto-connects to http://localhost:3001; Android Emulator auto-connects to http://10.0.2.2:3001)"
exec flutter run
