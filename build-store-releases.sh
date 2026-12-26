#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Avizaa DPP — Google Play (.aab) & Apple App Store (.ipa) Release Builder
# Uses portable Flutter, JDK 21, Android SDK, and caches strictly in ./.tools/
# on your external hard drive.
#
# Usage:
#   ./build-store-releases.sh --init-keystore   # Step 1 (once): create Play upload key
#   ./build-store-releases.sh --android         # Build signed Google Play .aab
#   ./build-store-releases.sh --ios             # Build Apple App Store .ipa / Archive
#   ./build-store-releases.sh --bump-build      # Increment +N build number in pubspec.yaml
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$ROOT_DIR/mobile"
TOOLS_DIR="$ROOT_DIR/.tools"
KEYSTORE_DIR="$TOOLS_DIR/keystore"
KEYSTORE_PATH="$KEYSTORE_DIR/avizaa-upload-keystore.jks"
KEY_PROPS_PATH="$MOBILE_DIR/android/key.properties"
PROD_API_URL="${AVIZAA_API_URL:-https://dpp.avizaa.com}"

export PUB_CACHE="$TOOLS_DIR/pub-cache"
export GRADLE_USER_HOME="$TOOLS_DIR/gradle-home"
export ANDROID_HOME="$TOOLS_DIR/android-sdk"
export ANDROID_SDK_ROOT="$TOOLS_DIR/android-sdk"
export ANDROID_USER_HOME="$TOOLS_DIR/android-home"

if [[ -x "$TOOLS_DIR/flutter/bin/flutter" ]]; then
  export PATH="$TOOLS_DIR/flutter/bin:$PATH"
fi

if [[ -d "$TOOLS_DIR/jdk/Contents/Home/bin" ]]; then
  export JAVA_HOME="$TOOLS_DIR/jdk/Contents/Home"
  export PATH="$JAVA_HOME/bin:$PATH"
elif [[ -d "$TOOLS_DIR/jdk/bin" ]]; then
  export JAVA_HOME="$TOOLS_DIR/jdk"
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if [[ -d "$TOOLS_DIR/android-sdk/platform-tools" ]]; then
  export PATH="$TOOLS_DIR/android-sdk/platform-tools:$TOOLS_DIR/android-sdk/cmdline-tools/latest/bin:$PATH"
fi

require_tool() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "ERROR: '$1' not found. Run './start-mobile-local.sh --setup-android' first." >&2
    exit 1
  fi
}

cmd_init_keystore() {
  require_tool keytool
  mkdir -p "$KEYSTORE_DIR"

  if [[ -f "$KEYSTORE_PATH" ]]; then
    echo "Upload keystore already exists at: $KEYSTORE_PATH"
    echo "Delete it manually ONLY if you have not yet uploaded to Google Play."
    exit 0
  fi

  echo "=== Creating Google Play Upload Keystore (RSA 2048, 25-year validity) ==="
  echo "Store path (outside git): $KEYSTORE_PATH"
  echo ""
  read -r -s -p "Enter a strong keystore password (min 8 chars): " STORE_PASS
  echo ""
  read -r -s -p "Confirm keystore password: " STORE_PASS_CONFIRM
  echo ""

  if [[ "$STORE_PASS" != "$STORE_PASS_CONFIRM" || ${#STORE_PASS} -lt 8 ]]; then
    echo "ERROR: Passwords do not match or are shorter than 8 characters." >&2
    exit 1
  fi

  keytool -genkey -v \
    -keystore "$KEYSTORE_PATH" \
    -storetype JKS \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -alias avizaa-upload \
    -storepass "$STORE_PASS" \
    -keypass "$STORE_PASS" \
    -dname "CN=Avizaa LTD, OU=Engineering, O=Avizaa LTD, L=London, ST=London, C=GB"

  cat > "$KEY_PROPS_PATH" <<EOF
storePassword=$STORE_PASS
keyPassword=$STORE_PASS
keyAlias=avizaa-upload
storeFile=$KEYSTORE_PATH
EOF
  chmod 600 "$KEY_PROPS_PATH" "$KEYSTORE_PATH"

  echo ""
  echo "SUCCESS: Created keystore and gitignored $KEY_PROPS_PATH."
  echo "IMPORTANT: Back up $KEYSTORE_PATH + password into your password manager / encrypted drive!"
  echo ""
  echo "Upload Key SHA-256 Fingerprint:"
  keytool -list -v -keystore "$KEYSTORE_PATH" -alias avizaa-upload -storepass "$STORE_PASS" | grep -E "SHA256|SHA1" || true
}

cmd_bump_build() {
  python3 - "$MOBILE_DIR/pubspec.yaml" <<'PY'
import re, sys
path = sys.argv[1]
text = open(path, "r", encoding="utf-8").read()
m = re.search(r"^version:\s*([0-9]+\.[0-9]+\.[0-9]+)\+([0-9]+)\s*$", text, re.M)
if not m:
    sys.exit("Could not find 'version: X.Y.Z+N' in pubspec.yaml")
ver, build = m.group(1), int(m.group(2)) + 1
updated = text[:m.start()] + f"version: {ver}+{build}" + text[m.end():]
open(path, "w", encoding="utf-8").write(updated)
print(f"Bumped mobile/pubspec.yaml version to {ver}+{build}")
PY
}

cmd_build_android() {
  require_tool flutter
  require_tool java

  if [[ ! -f "$KEY_PROPS_PATH" ]]; then
    echo "ERROR: $KEY_PROPS_PATH not found." >&2
    echo "Run './build-store-releases.sh --init-keystore' once before building a Google Play .aab." >&2
    exit 1
  fi

  echo "=== Building Signed Google Play App Bundle (.aab) ==="
  echo "App ID: com.avizaa.dpp"
  echo "API URL: $PROD_API_URL"

  cd "$MOBILE_DIR"
  flutter pub get
  flutter analyze
  flutter test
  flutter build appbundle --release \
    --dart-define="AVIZAA_API_URL=$PROD_API_URL"

  local aab="$MOBILE_DIR/build/app/outputs/bundle/release/app-release.aab"
  echo ""
  echo "================================================================="
  echo "READY FOR GOOGLE PLAY CONSOLE:"
  echo "  $aab"
  echo "  Size: $(du -h "$aab" | awk '{print $1}')"
  echo "================================================================="
}

cmd_build_ios() {
  if [[ "$(uname -s)" != "Darwin" ]]; then
    echo "ERROR: Apple App Store iOS builds require macOS with Xcode installed." >&2
    exit 1
  fi
  require_tool flutter
  if ! command -v xcodebuild >/dev/null 2>&1; then
    echo "ERROR: Xcode is not installed. Install Xcode from the Mac App Store first." >&2
    exit 1
  fi

  echo "=== Building Apple App Store Archive / .ipa ==="
  echo "Bundle ID: com.avizaa.dpp"
  echo "API URL:   $PROD_API_URL"

  cd "$MOBILE_DIR"
  flutter pub get
  flutter analyze
  flutter test

  # Generate Flutter's ephemeral iOS configs & FlutterGeneratedPluginSwiftPackage
  # (--no-codesign ensures this succeeds even before an Apple signing team is set in Xcode)
  flutter build ios --config-only --release --no-codesign --dart-define="AVIZAA_API_URL=$PROD_API_URL"

  # Run pod install only if a Podfile exists
  if [[ -f ios/Podfile ]]; then
    if command -v pod >/dev/null 2>&1; then
      (cd ios && pod install)
    else
      echo "NOTE: CocoaPods ('pod') not found on PATH. Install via 'sudo gem install cocoapods' or 'brew install cocoapods'."
    fi
  fi

  echo ""
  echo "Building release archive (if signing Team ID is not yet chosen, Xcode will open next)..."
  if flutter build ipa --release --dart-define="AVIZAA_API_URL=$PROD_API_URL"; then
    echo ""
    echo "================================================================="
    echo "READY FOR APPLE APP STORE CONNECT (Transporter / Xcode Organizer):"
    ls -lh "$MOBILE_DIR/build/ios/ipa/"*.ipa 2>/dev/null || true
    echo "================================================================="
  else
    echo ""
    echo ">>> Opening Xcode workspace so you can select your Apple Developer Team once:"
    echo "    1. Select 'Runner' target -> 'Signing & Capabilities'"
    echo "    2. Check 'Automatically manage signing' & pick your Avizaa LTD Team"
    echo "    3. Confirm 'Near Field Communication Tag Reading' capability is listed"
    echo "    4. Choose Product -> Archive -> Distribute App -> App Store Connect"
    open "$MOBILE_DIR/ios/Runner.xcworkspace"
  fi
}

case "${1:-}" in
  --init-keystore) cmd_init_keystore ;;
  --android)       cmd_build_android ;;
  --ios)           cmd_build_ios ;;
  --bump-build)    cmd_bump_build ;;
  *)
    cat <<'HELP'
Avizaa DPP Store Release Builder (Google Play & Apple App Store)

Commands:
  ./build-store-releases.sh --init-keystore   Create Android Play Store upload keystore (run once)
  ./build-store-releases.sh --android         Build signed Google Play App Bundle (.aab)
  ./build-store-releases.sh --ios             Build Apple App Store .ipa / Archive (macOS + Xcode)
  ./build-store-releases.sh --bump-build      Increment +N build number in mobile/pubspec.yaml

See docs/STORE_DEPLOYMENT.md for the complete Play Console & App Store Connect submission guide.
HELP
    ;;
esac
