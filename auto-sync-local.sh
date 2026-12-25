#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TOOLS_DIR="$ROOT_DIR/.tools"
PORTABLE_NODE_DIR="$TOOLS_DIR/node"
BRANCH="${SYNC_BRANCH:-main}"
POLL_SECONDS="${SYNC_INTERVAL:-10}"
VOICE_ENABLED=1

for arg in "$@"; do
  case "$arg" in
    --quiet|-q) VOICE_ENABLED=0 ;;
  esac
done

say_status() {
  local msg="$1"
  echo "[auto-sync $(date '+%H:%M:%S')] $msg"
  if [ "$VOICE_ENABLED" -eq 1 ] && command -v say >/dev/null 2>&1; then
    say "$msg" >/dev/null 2>&1 &
  fi
}

# Keep npm cache on the external hard disk
mkdir -p "$TOOLS_DIR/npm-cache"
export npm_config_cache="$TOOLS_DIR/npm-cache"

ensure_portable_node() {
  if [ -x "$PORTABLE_NODE_DIR/bin/node" ]; then
    export PATH="$PORTABLE_NODE_DIR/bin:$PATH"
  fi

  local need_node=0
  if ! command -v node >/dev/null 2>&1; then
    need_node=1
  else
    local major
    major="$(node -p "process.versions.node.split('.')[0]")"
    if [ "$major" -lt 20 ]; then
      need_node=1
    fi
  fi

  if [ "$need_node" -eq 1 ]; then
    local os_name arch_raw node_arch tarball extract_dir
    os_name="$(uname -s | tr '[:upper:]' '[:lower:]')"
    arch_raw="$(uname -m)"
    case "$arch_raw" in
      arm64|aarch64) node_arch="arm64" ;;
      x86_64|amd64)  node_arch="x64" ;;
      *) echo "Unsupported architecture: $arch_raw"; exit 1 ;;
    esac

    say_status "Installing portable Node 22 on external drive."
    tarball="$(curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | grep -oE "node-v22\.[0-9]+\.[0-9]+-${os_name}-${node_arch}\.tar\.gz" | head -n 1)"
    extract_dir="${tarball%.tar.gz}"
    rm -rf "$PORTABLE_NODE_DIR" "$TOOLS_DIR/$extract_dir"
    curl -fL "https://nodejs.org/dist/latest-v22.x/$tarball" | tar -xz -C "$TOOLS_DIR" || true
    mv "$TOOLS_DIR/$extract_dir" "$PORTABLE_NODE_DIR"

    if [ ! -x "$PORTABLE_NODE_DIR/bin/npm" ] && [ -f "$PORTABLE_NODE_DIR/lib/node_modules/npm/bin/npm-cli.js" ]; then
      printf '#!/usr/bin/env bash\nDIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"\nexec "$DIR/node" "$DIR/../lib/node_modules/npm/bin/npm-cli.js" "$@"\n' > "$PORTABLE_NODE_DIR/bin/npm"
      chmod +x "$PORTABLE_NODE_DIR/bin/npm"
    fi
    if [ ! -x "$PORTABLE_NODE_DIR/bin/npx" ] && [ -f "$PORTABLE_NODE_DIR/lib/node_modules/npm/bin/npx-cli.js" ]; then
      printf '#!/usr/bin/env bash\nDIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"\nexec "$DIR/node" "$DIR/../lib/node_modules/npm/bin/npx-cli.js" "$@"\n' > "$PORTABLE_NODE_DIR/bin/npx"
      chmod +x "$PORTABLE_NODE_DIR/bin/npx"
    fi
    xattr -dr com.apple.quarantine "$PORTABLE_NODE_DIR" 2>/dev/null || true
    export PATH="$PORTABLE_NODE_DIR/bin:$PATH"
  fi
}

BACKEND_PID=""
FRONTEND_PID=""

kill_tree() {
  local pid="$1"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    pkill -TERM -P "$pid" 2>/dev/null || true
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

free_port() {
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    local pids
    pids="$(lsof -ti :"$port" -sTCP:LISTEN 2>/dev/null || true)"
    if [ -n "$pids" ]; then
      echo "$pids" | xargs kill -TERM 2>/dev/null || true
      sleep 0.5
    fi
  fi
}

stop_servers() {
  kill_tree "$FRONTEND_PID"
  kill_tree "$BACKEND_PID"
  FRONTEND_PID=""
  BACKEND_PID=""
  free_port 5173
  free_port 3000
}

cleanup() {
  echo ""
  say_status "Stopping Avizaa DPP servers. Safe to eject external drive."
  stop_servers
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

ensure_env_and_deps() {
  local force_backend="${1:-0}"
  local force_frontend="${2:-0}"

  if [ ! -f "$ROOT_DIR/backend/.env" ]; then
    cp "$ROOT_DIR/backend/.env.example" "$ROOT_DIR/backend/.env"
    echo "[auto-sync] Created backend/.env from .env.example"
  fi

  if [ "$force_backend" -eq 1 ] || [ ! -d "$ROOT_DIR/backend/node_modules" ]; then
    say_status "Installing backend dependencies."
    (cd "$ROOT_DIR/backend" && npm install --no-package-lock)
  fi

  if [ "$force_frontend" -eq 1 ] || [ ! -d "$ROOT_DIR/frontend/node_modules" ]; then
    say_status "Installing frontend dependencies."
    (cd "$ROOT_DIR/frontend" && npm install --no-package-lock)
  fi
}

run_checks_and_seed() {
  echo "[auto-sync] Running backend tests..."
  if ! (cd "$ROOT_DIR/backend" && npm test); then
    say_status "Warning: backend tests failed after update. Check terminal output."
    return 1
  fi
  echo "[auto-sync] Seeding demo database (idempotent)..."
  (cd "$ROOT_DIR/backend" && npm run seed)
  return 0
}

start_servers() {
  stop_servers
  echo "[auto-sync] Starting Backend API on http://localhost:3000 ..."
  (cd "$ROOT_DIR/backend" && npm run dev) &
  BACKEND_PID=$!

  echo "[auto-sync] Starting Frontend UI on http://localhost:5173 ..."
  (cd "$ROOT_DIR/frontend" && npm run dev) &
  FRONTEND_PID=$!

  say_status "Avizaa DPP is live on port 5173."
}

# === Initial Boot ===
echo "================================================================="
echo "  Avizaa DPP — Hands-Free Auto-Sync & Voice Dev Agent"
echo "  Path     : $ROOT_DIR"
echo "  Watching : origin/$BRANCH every ${POLL_SECONDS}s (Voice: $VOICE_ENABLED)"
echo "  Press Ctrl+C anytime to stop both servers cleanly."
echo "================================================================="

ensure_portable_node
echo "[auto-sync] Node $(node -v) | npm $(npm -v)"
ensure_env_and_deps 0 0
run_checks_and_seed || true
start_servers

# === Continuous Git Auto-Sync Loop ===
while true; do
  sleep "$POLL_SECONDS"

  if ! git -C "$ROOT_DIR" fetch origin "$BRANCH" --quiet 2>/dev/null; then
    echo "[auto-sync $(date '+%H:%M:%S')] Network fetch skipped (will retry in ${POLL_SECONDS}s)."
    continue
  fi

  LOCAL_SHA="$(git -C "$ROOT_DIR" rev-parse HEAD)"
  REMOTE_SHA="$(git -C "$ROOT_DIR" rev-parse "origin/$BRANCH")"

  if [ "$LOCAL_SHA" = "$REMOTE_SHA" ]; then
    continue
  fi

  COMMIT_MSG="$(git -C "$ROOT_DIR" log -1 --pretty=%s "origin/$BRANCH")"
  CHANGED_FILES="$(git -C "$ROOT_DIR" diff --name-only "$LOCAL_SHA" "$REMOTE_SHA")"

  say_status "New Avizaa DPP update detected. Pulling changes and restarting servers."
  echo "[auto-sync] Commit: $COMMIT_MSG"

  stop_servers

  # Discard platform-specific lockfile drift (e.g., macOS arm64 npm metadata) before pulling
  git -C "$ROOT_DIR" checkout -- backend/package-lock.json frontend/package-lock.json 2>/dev/null || true

  if ! git -C "$ROOT_DIR" pull --ff-only origin "$BRANCH"; then
    say_status "Git pull failed due to local changes. Restarting previous version."
    start_servers
    continue
  fi

  # If this auto-sync script itself changed, re-exec the updated script cleanly
  if echo "$CHANGED_FILES" | grep -q '^auto-sync-local\.sh$'; then
    say_status "Auto-sync agent updated itself. Reloading."
    exec "$ROOT_DIR/auto-sync-local.sh" "$@"
  fi

  NEED_BE_INSTALL=0
  NEED_FE_INSTALL=0
  echo "$CHANGED_FILES" | grep -qE '^backend/package(-lock)?\.json$' && NEED_BE_INSTALL=1
  echo "$CHANGED_FILES" | grep -qE '^frontend/package(-lock)?\.json$' && NEED_FE_INSTALL=1

  ensure_env_and_deps "$NEED_BE_INSTALL" "$NEED_FE_INSTALL"
  run_checks_and_seed || true
  start_servers
done
