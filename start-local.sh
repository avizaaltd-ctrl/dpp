#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== Avizaa DPP — Local Setup & Launcher (macOS / Linux) ==="
echo "Project path: $ROOT_DIR"

# 1. Verify Node.js 20+
if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is not installed. Install Node.js 22 LTS (e.g., brew install node@22) and retry."
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20+ is required (found $(node -v))."
  exit 1
fi
echo "Using Node.js $(node -v) ($(uname -m))"

# 2. Ensure backend/.env exists
if [ ! -f "$ROOT_DIR/backend/.env" ]; then
  cp "$ROOT_DIR/backend/.env.example" "$ROOT_DIR/backend/.env"
  echo "Created backend/.env from .env.example (local SQLite mode)."
fi

# 3. Install dependencies if missing (or when --reinstall is passed)
REINSTALL="${1:-}"
if [ "$REINSTALL" = "--reinstall" ] || [ ! -d "$ROOT_DIR/backend/node_modules" ]; then
  echo "Installing backend dependencies..."
  (cd "$ROOT_DIR/backend" && npm install)
fi

if [ "$REINSTALL" = "--reinstall" ] || [ ! -d "$ROOT_DIR/frontend/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd "$ROOT_DIR/frontend" && npm install)
fi

# 4. Run backend tests and seed demo passports (idempotent)
echo "Running backend integration test suite..."
(cd "$ROOT_DIR/backend" && npm test)

echo "Seeding local SQLite database with demo EU Battery Passports..."
(cd "$ROOT_DIR/backend" && npm run seed)

# 5. Start backend and frontend with clean shutdown trap (safe for external drive ejection)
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
