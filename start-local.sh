#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TOOLS_DIR="$ROOT_DIR/.tools"
PORTABLE_NODE_DIR="$TOOLS_DIR/node"

echo "=== Avizaa DPP — Local Setup & Launcher (macOS / Linux) ==="
echo "Project path: $ROOT_DIR"

# Keep npm cache on the same drive (ideal for external hard disks)
mkdir -p "$TOOLS_DIR/npm-cache"
export npm_config_cache="$TOOLS_DIR/npm-cache"

# 1. Use portable Node.js on external drive if already installed
if [ -x "$PORTABLE_NODE_DIR/bin/node" ]; then
  export PATH="$PORTABLE_NODE_DIR/bin:$PATH"
fi

# 2. Check for Node.js 20+; if missing, install portable Node.js 22 LTS into .tools/node on this drive
NEED_PORTABLE_NODE=0
if ! command -v node >/dev/null 2>&1; then
  NEED_PORTABLE_NODE=1
else
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
  if [ "$NODE_MAJOR" -lt 20 ]; then
    echo "System Node.js is $(node -v) (< 20). Installing portable Node.js 22 LTS on this drive..."
    NEED_PORTABLE_NODE=1
  fi
fi

if [ "$NEED_PORTABLE_NODE" -eq 1 ]; then
  OS_NAME="$(uname -s | tr '[:upper:]' '[:lower:]')"
  ARCH_RAW="$(uname -m)"
  case "$ARCH_RAW" in
    arm64|aarch64) NODE_ARCH="arm64" ;;
    x86_64|amd64)  NODE_ARCH="x64" ;;
    *)
      echo "Error: Unsupported CPU architecture: $ARCH_RAW"
      exit 1
      ;;
  esac

  echo "Installing portable Node.js 22 LTS ($OS_NAME-$NODE_ARCH) into $PORTABLE_NODE_DIR ..."
  TARBALL="$(curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | grep -oE "node-v22\.[0-9]+\.[0-9]+-${OS_NAME}-${NODE_ARCH}\.tar\.gz" | head -n 1)"
  if [ -z "$TARBALL" ]; then
    echo "Error: Could not resolve latest Node.js 22 LTS archive for ${OS_NAME}-${NODE_ARCH}."
    exit 1
  fi

  EXTRACT_DIR="${TARBALL%.tar.gz}"
  rm -rf "$PORTABLE_NODE_DIR" "$TOOLS_DIR/$EXTRACT_DIR"
  echo "Downloading https://nodejs.org/dist/latest-v22.x/$TARBALL ..."
  curl -fL "https://nodejs.org/dist/latest-v22.x/$TARBALL" | tar -xz -C "$TOOLS_DIR" || true
  if [ ! -x "$TOOLS_DIR/$EXTRACT_DIR/bin/node" ]; then
    echo "Error: Failed to extract portable Node.js binary into $TOOLS_DIR."
    exit 1
  fi
  mv "$TOOLS_DIR/$EXTRACT_DIR" "$PORTABLE_NODE_DIR"

  # Fallback wrapper scripts if external drive is formatted exFAT (no POSIX symlinks)
  if [ ! -x "$PORTABLE_NODE_DIR/bin/npm" ] && [ -f "$PORTABLE_NODE_DIR/lib/node_modules/npm/bin/npm-cli.js" ]; then
    cat <<'EOF' > "$PORTABLE_NODE_DIR/bin/npm"
#!/usr/bin/env bash
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "$DIR/node" "$DIR/../lib/node_modules/npm/bin/npm-cli.js" "$@"
EOF
    chmod +x "$PORTABLE_NODE_DIR/bin/npm"
  fi
  if [ ! -x "$PORTABLE_NODE_DIR/bin/npx" ] && [ -f "$PORTABLE_NODE_DIR/lib/node_modules/npm/bin/npx-cli.js" ]; then
    cat <<'EOF' > "$PORTABLE_NODE_DIR/bin/npx"
#!/usr/bin/env bash
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "$DIR/node" "$DIR/../lib/node_modules/npm/bin/npx-cli.js" "$@"
EOF
    chmod +x "$PORTABLE_NODE_DIR/bin/npx"
  fi

  # Clear macOS quarantine attribute if present
  xattr -dr com.apple.quarantine "$PORTABLE_NODE_DIR" 2>/dev/null || true

  export PATH="$PORTABLE_NODE_DIR/bin:$PATH"
  echo "Portable Node.js installed at $PORTABLE_NODE_DIR"
fi

echo "Using Node.js $(node -v) ($(which node))"
echo "Using npm $(npm -v) (cache: $npm_config_cache)"

# 3. Ensure backend/.env exists
if [ ! -f "$ROOT_DIR/backend/.env" ]; then
  cp "$ROOT_DIR/backend/.env.example" "$ROOT_DIR/backend/.env"
  echo "Created backend/.env from .env.example (local SQLite mode)."
fi

# 4. Install dependencies if missing (or when --reinstall is passed)
REINSTALL="${1:-}"
if [ "$REINSTALL" = "--reinstall" ] || [ ! -d "$ROOT_DIR/backend/node_modules" ]; then
  echo "Installing backend dependencies..."
  (cd "$ROOT_DIR/backend" && npm install)
fi

if [ "$REINSTALL" = "--reinstall" ] || [ ! -d "$ROOT_DIR/frontend/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd "$ROOT_DIR/frontend" && npm install)
fi

# 5. Run backend tests and seed demo passports (idempotent)
echo "Running backend integration test suite..."
(cd "$ROOT_DIR/backend" && npm test)

echo "Seeding local SQLite database with demo EU Battery Passports..."
(cd "$ROOT_DIR/backend" && npm run seed)

# 6. Start backend and frontend with clean shutdown trap (safe for external drive ejection)
BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo ""
  echo "Stopping Avizaa DPP local servers..."
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
  echo "All servers stopped cleanly. Safe to eject external drive."
}
trap cleanup EXIT INT TERM

echo "Starting Backend API on http://localhost:3000 ..."
(cd "$ROOT_DIR/backend" && npm run dev) &
BACKEND_PID=$!

echo "Starting Frontend UI on http://localhost:5173 ..."
(cd "$ROOT_DIR/frontend" && npm run dev) &
FRONTEND_PID=$!

echo ""
echo "========================================================="
echo "  Avizaa DPP is running locally!"
echo "  Frontend UI : http://localhost:5173"
echo "  Backend API : http://localhost:3000/api/v1/health"
echo "  Press Ctrl+C to stop both servers cleanly."
echo "========================================================="
echo ""

wait
