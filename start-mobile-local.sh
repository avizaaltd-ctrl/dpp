#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Avizaa DPP — External-Hard-Disk-Only Flutter + Android Wireless Launcher
# Installs Flutter, OpenJDK 21, Android SDK/ADB, Gradle cache, and Pub cache
# strictly inside ./.tools/ on your external drive (zero internal SSD bloat).
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$ROOT_DIR/mobile"
TOOLS_DIR="$ROOT_DIR/.tools"

PORTABLE_FLUTTER_DIR="$TOOLS_DIR/flutter"
PORTABLE_JDK_DIR="$TOOLS_DIR/jdk"
PORTABLE_ANDROID_SDK="$TOOLS_DIR/android-sdk"

export PUB_CACHE="$TOOLS_DIR/pub-cache"
export GRADLE_USER_HOME="$TOOLS_DIR/gradle-home"
export ANDROID_HOME="$PORTABLE_ANDROID_SDK"
export ANDROID_SDK_ROOT="$PORTABLE_ANDROID_SDK"
export ANDROID_USER_HOME="$TOOLS_DIR/android-home"

mkdir -p "$TOOLS_DIR" "$PUB_CACHE" "$GRADLE_USER_HOME" "$ANDROID_USER_HOME"

# Activate portable binaries on PATH if present
if [[ -x "$PORTABLE_FLUTTER_DIR/bin/flutter" ]]; then
  export PATH="$PORTABLE_FLUTTER_DIR/bin:$PATH"
fi

if [[ -d "$PORTABLE_JDK_DIR/Contents/Home/bin" ]]; then
  export JAVA_HOME="$PORTABLE_JDK_DIR/Contents/Home"
  export PATH="$JAVA_HOME/bin:$PATH"
elif [[ -d "$PORTABLE_JDK_DIR/bin" ]]; then
  export JAVA_HOME="$PORTABLE_JDK_DIR"
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if [[ -d "$PORTABLE_ANDROID_SDK/platform-tools" ]]; then
  export PATH="$PORTABLE_ANDROID_SDK/platform-tools:$PORTABLE_ANDROID_SDK/cmdline-tools/latest/bin:$PATH"
fi

install_portable_flutter() {
  if command -v flutter >/dev/null 2>&1; then
    return
  fi
  echo ">>> Installing Flutter SDK (stable) onto external disk: $PORTABLE_FLUTTER_DIR"
  git clone --depth 1 -b stable https://github.com/flutter/flutter.git "$PORTABLE_FLUTTER_DIR"
  export PATH="$PORTABLE_FLUTTER_DIR/bin:$PATH"
}

install_portable_jdk() {
  if [[ -n "${JAVA_HOME:-}" && -x "$JAVA_HOME/bin/java" ]]; then
    echo ">>> Portable JDK already installed at $JAVA_HOME"
    return
  fi
  local arch="aarch64"
  [[ "$(uname -m)" == "x86_64" ]] && arch="x64"
  local url="https://api.adoptium.net/v3/binary/latest/21/ga/mac/${arch}/jdk/hotspot/normal/eclipse"
  local archive="$TOOLS_DIR/temurin-jdk21.tar.gz"
  local extract_tmp="$TOOLS_DIR/jdk-tmp"

  echo ">>> Downloading Portable OpenJDK 21 ($arch) onto external disk..."
  rm -rf "$extract_tmp" "$PORTABLE_JDK_DIR"
  mkdir -p "$extract_tmp"
  curl -fL --progress-bar "$url" -o "$archive"
  tar -xzf "$archive" -C "$extract_tmp"
  rm -f "$archive"

  local top_dir
  top_dir="$(find "$extract_tmp" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  mv "$top_dir" "$PORTABLE_JDK_DIR"
  rmdir "$extract_tmp" 2>/dev/null || true

  if command -v xattr >/dev/null 2>&1; then
    xattr -dr com.apple.quarantine "$PORTABLE_JDK_DIR" 2>/dev/null || true
  fi

  if [[ -d "$PORTABLE_JDK_DIR/Contents/Home/bin" ]]; then
    export JAVA_HOME="$PORTABLE_JDK_DIR/Contents/Home"
  else
    export JAVA_HOME="$PORTABLE_JDK_DIR"
  fi
  export PATH="$JAVA_HOME/bin:$PATH"
  echo ">>> JDK ready: $("$JAVA_HOME/bin/java" -version 2>&1 | head -n 1)"
}

install_portable_android_sdk() {
  if [[ ! -x "$PORTABLE_ANDROID_SDK/cmdline-tools/latest/bin/sdkmanager" ]]; then
    echo ">>> Downloading Android Command-Line Tools onto external disk: $PORTABLE_ANDROID_SDK"
    local tools_url
    tools_url="$(curl -fsSL https://developer.android.com/studio 2>/dev/null | grep -oE 'https://dl\.google\.com/android/repository/commandlinetools-mac-[0-9]+_latest\.zip' | head -n 1 || true)"
    tools_url="${tools_url:-https://dl.google.com/android/repository/commandlinetools-mac-11076708_latest.zip}"

    local zip_file="$TOOLS_DIR/cmdline-tools.zip"
    local tmp_dir="$TOOLS_DIR/cmdline-tmp"
    rm -rf "$tmp_dir" "$PORTABLE_ANDROID_SDK/cmdline-tools/latest"
    mkdir -p "$tmp_dir" "$PORTABLE_ANDROID_SDK/cmdline-tools"

    curl -fL --progress-bar "$tools_url" -o "$zip_file"
    unzip -q "$zip_file" -d "$tmp_dir"
    rm -f "$zip_file"

    mv "$tmp_dir/cmdline-tools" "$PORTABLE_ANDROID_SDK/cmdline-tools/latest"
    rm -rf "$tmp_dir"
  fi

  export PATH="$PORTABLE_ANDROID_SDK/platform-tools:$PORTABLE_ANDROID_SDK/cmdline-tools/latest/bin:$PATH"

  echo ">>> Accepting Android SDK licenses & installing platform-tools (adb), android-36, build-tools;36.0.0..."
  yes | sdkmanager --sdk_root="$PORTABLE_ANDROID_SDK" --licenses >/dev/null 2>&1 || true
  sdkmanager --sdk_root="$PORTABLE_ANDROID_SDK" \
    "platform-tools" \
    "platforms;android-36" \
    "build-tools;36.0.0"

  if command -v xattr >/dev/null 2>&1; then
    xattr -dr com.apple.quarantine "$PORTABLE_ANDROID_SDK" 2>/dev/null || true
  fi

  if command -v flutter >/dev/null 2>&1; then
    flutter config --android-sdk "$PORTABLE_ANDROID_SDK" >/dev/null
    if [[ -n "${JAVA_HOME:-}" ]]; then
      flutter config --jdk-dir "$JAVA_HOME" >/dev/null
    fi
  fi

  echo ">>> Portable Android SDK & ADB ready at: $(which adb)"
}

pair_wireless_android() {
  if ! command -v adb >/dev/null 2>&1; then
    echo "ADB not installed yet. Running --setup-android onto external disk first..."
    install_portable_flutter
    install_portable_jdk
    install_portable_android_sdk
  fi

  echo ""
  echo "=== Wireless Android Debugging Setup (Same Wi-Fi) ==="
  echo "On your Android phone:"
  echo "  1. Settings -> Developer options -> Wireless debugging -> ON"
  echo "  2. Tap 'Wireless debugging' -> tap 'Pair device with pairing code'"
  echo ""
  read -r -p "Enter PAIRING IP:PORT (e.g. 192.168.1.42:37123) [press Enter if already paired]: " PAIR_ADDR
  if [[ -n "$PAIR_ADDR" ]]; then
    read -r -p "Enter 6-digit Wi-Fi pairing code: " PAIR_CODE
    adb pair "$PAIR_ADDR" "$PAIR_CODE"
  fi

  echo ""
  echo "Now look at the MAIN 'Wireless debugging' screen (the port is DIFFERENT from the pairing port):"
  read -r -p "Enter CONNECT IP:PORT (e.g. 192.168.1.42:41235): " CONN_ADDR
  if [[ -n "$CONN_ADDR" ]]; then
    adb connect "$CONN_ADDR"
  fi

  echo ""
  echo "Connected ADB devices:"
  adb devices
}

echo "=== Avizaa DPP — External-Disk Flutter Mobile Launcher ==="
echo "Project path: $MOBILE_DIR"
echo "Tools path:   $TOOLS_DIR (external disk)"

case "${1:-}" in
  --install-portable|--setup-android)
    install_portable_flutter
    install_portable_jdk
    install_portable_android_sdk
    echo ""
    echo "All mobile tools are installed on your external hard disk!"
    echo "Next step — connect your Android phone wirelessly:"
    echo "  ./start-mobile-local.sh --pair-wireless"
    exit 0
    ;;
  --pair-wireless)
    pair_wireless_android
    ;;
  --push-apk)
    if ! command -v flutter >/dev/null 2>&1 || ! command -v adb >/dev/null 2>&1; then
      echo "Run ./start-mobile-local.sh --setup-android first."
      exit 1
    fi
    DEV="$(adb devices | awk '$2=="device"{print $1; exit}')"
    if [[ -z "$DEV" ]]; then
      echo "No Android device connected. Connect USB or run ./start-mobile-local.sh --pair-wireless."
      exit 1
    fi
    cd "$MOBILE_DIR"
    flutter pub get
    flutter build apk --debug --dart-define=AVIZAA_API_URL=http://localhost:3000
    adb -s "$DEV" push build/app/outputs/flutter-apk/app-debug.apk /sdcard/Download/avizaa-dpp.apk
    adb -s "$DEV" reverse tcp:3000 tcp:3000 || true
    echo ""
    echo "APK pushed to /sdcard/Download/avizaa-dpp.apk on $DEV and port 3000 forwarded!"
    echo "Open File Manager -> Downloads -> tap avizaa-dpp.apk -> Install."
    exit 0
    ;;
  --release-prod)
    PROD_URL="${2:-https://dpp.avizaa.com}"
    if ! command -v flutter >/dev/null 2>&1; then
      echo "Run ./start-mobile-local.sh --setup-android first."
      exit 1
    fi
    cd "$MOBILE_DIR"
    flutter pub get
    echo ">>> Building signed release APK pointed at $PROD_URL ..."
    flutter build apk --release --dart-define="AVIZAA_API_URL=$PROD_URL"
    cp build/app/outputs/flutter-apk/app-release.apk "$MOBILE_DIR/avizaa-dpp-live.apk"
    echo ""
    echo "Production Release APK ready at:"
    echo "  $MOBILE_DIR/avizaa-dpp-live.apk"
    if command -v adb >/dev/null 2>&1; then
      DEV="$(adb devices 2>/dev/null | awk '$2=="device"{print $1; exit}')"
      if [[ -n "$DEV" ]]; then
        echo ">>> Pushing release APK to connected Android device ($DEV)..."
        adb -s "$DEV" push "$MOBILE_DIR/avizaa-dpp-live.apk" /sdcard/Download/avizaa-dpp-live.apk
        echo ""
        echo "Pushed to /sdcard/Download/avizaa-dpp-live.apk on $DEV!"
        echo "On your phone: File Manager -> Downloads -> tap avizaa-dpp-live.apk -> Install/Update."
      else
        echo "Tip: Connect your phone or share mobile/avizaa-dpp-live.apk directly to any Android device."
      fi
    fi
    exit 0
    ;;
  --ios-sim)
    API_URL="${2:-https://dpp.avizaa.com}"
    if [[ "$(uname -s)" != "Darwin" ]]; then
      echo "Error: iOS Simulator requires macOS with Xcode installed."
      exit 1
    fi
    if ! command -v flutter >/dev/null 2>&1; then
      echo "Run ./start-mobile-local.sh --setup-android first to install portable Flutter into .tools/."
      exit 1
    fi
    if ! command -v xcrun >/dev/null 2>&1; then
      echo "Error: Xcode Command Line Tools not found. Install Xcode from the Mac App Store first."
      exit 1
    fi

    SIM_APP="$(xcode-select -p)/Applications/Simulator.app"

    # Boot the first available iPhone simulator if none is booted yet
    BOOTED_UDID="$(xcrun simctl list devices booted | grep -Eo '[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}' | head -n 1 || true)"
    if [[ -z "$BOOTED_UDID" ]]; then
      FIRST_IPHONE_UDID="$(xcrun simctl list devices available | grep -i 'iPhone' | grep -Eo '[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}' | tail -n 1 || true)"
      if [[ -z "$FIRST_IPHONE_UDID" ]]; then
        echo "Error: No iOS Simulator runtime installed yet."
        echo "Open Xcode -> Settings -> Components (or Platforms) -> download iOS Simulator runtime."
        exit 1
      fi
      echo ">>> Booting iPhone Simulator ($FIRST_IPHONE_UDID)..."
      xcrun simctl boot "$FIRST_IPHONE_UDID" || true
      BOOTED_UDID="$FIRST_IPHONE_UDID"
      sleep 3
    fi

    echo ">>> Opening iOS Simulator GUI ($BOOTED_UDID)..."
    open -b com.apple.iphonesimulator --args -CurrentDeviceUDID "$BOOTED_UDID" 2>/dev/null \
      || open -b com.apple.iphonesimulator 2>/dev/null \
      || open "$SIM_APP" --args -CurrentDeviceUDID "$BOOTED_UDID" 2>/dev/null \
      || true

    cd "$MOBILE_DIR"
    flutter pub get
    echo ""
    echo "Launching Avizaa DPP on iOS Simulator ($BOOTED_UDID) -> $API_URL ..."
    echo "Tip: Press Cmd+S inside Simulator to capture crisp App Store screenshots!"
    exec flutter run -d "$BOOTED_UDID" --dart-define="AVIZAA_API_URL=$API_URL"
    ;;
esac

if ! command -v flutter >/dev/null 2>&1; then
  echo ""
  echo "Error: Flutter SDK is not installed yet."
  echo "Install Flutter + JDK 21 + Android SDK/ADB strictly onto your external hard disk:"
  echo "  ./start-mobile-local.sh --setup-android"
  exit 1
fi

if ! command -v adb >/dev/null 2>&1; then
  echo ""
  echo "Notice: Android SDK / ADB is not installed yet on your external hard disk."
  echo "Run this once to install JDK 21 + Android SDK/ADB into .tools/:"
  echo "  ./start-mobile-local.sh --setup-android"
  exit 1
fi

# Check local backend on port 3000
if ! curl -sf http://localhost:3000/health >/dev/null 2>&1; then
  echo ""
  echo "Warning: Local backend is not reachable on http://localhost:3000."
  echo "Keep ./auto-sync-local.sh or ./start-local.sh running in another terminal!"
fi

# Forward Android phone's localhost:3000 -> Mac Mini's localhost:3000
DEV="$(adb devices 2>/dev/null | awk '$2=="device"{print $1; exit}')"
if [[ -n "$DEV" ]]; then
  echo ">>> Forwarding phone localhost:3000 -> Mac Mini localhost:3000 on $DEV..."
  adb -s "$DEV" reverse tcp:3000 tcp:3000 || true
else
  echo ""
  echo "No Android phone connected yet. Run:"
  echo "  ./start-mobile-local.sh --pair-wireless"
  exit 1
fi

cd "$MOBILE_DIR"
flutter pub get

echo ""
echo "Launching Avizaa DPP on $DEV (connected to http://localhost:3000)..."
exec flutter run -d "$DEV" --dart-define=AVIZAA_API_URL=http://localhost:3000
