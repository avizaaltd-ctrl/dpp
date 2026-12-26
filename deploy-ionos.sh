#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Avizaa DPP — One-Command IONOS Production Packager & Deployer
# Runs from your Mac Mini (external hard disk compatible; zero build RAM on IONOS).
#
# Usage:
#   ./deploy-ionos.sh --host user@ssh.ionos.example --dir ~/avizaa-dpp [--domain https://dpp.avizaa.com] [--seed]
#   ./deploy-ionos.sh --build-only          # Build & verify production bundle locally without SSH
#   ./deploy-ionos.sh --verify https://dpp.avizaa.com
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TOOLS_NODE="$ROOT_DIR/.tools/node/bin"
[[ -d "$TOOLS_NODE" ]] && export PATH="$TOOLS_NODE:$PATH"

IONOS_HOST="${IONOS_HOST:-}"
IONOS_DIR="${IONOS_DIR:-~/avizaa-dpp}"
IONOS_DOMAIN="${IONOS_DOMAIN:-}"
IONOS_PORT="${IONOS_PORT:-22}"
RUN_SEED=false
BUILD_ONLY=false
VERIFY_URL=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --host)       IONOS_HOST="$2"; shift 2 ;;
    --dir)        IONOS_DIR="$2"; shift 2 ;;
    --domain)     IONOS_DOMAIN="$2"; shift 2 ;;
    --port)       IONOS_PORT="$2"; shift 2 ;;
    --seed)       RUN_SEED=true; shift ;;
    --build-only) BUILD_ONLY=true; shift ;;
    --verify)     VERIFY_URL="$2"; shift 2 ;;
    -h|--help)
      sed -n '3,14p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1"
      exit 1
      ;;
  esac
done

verify_live_site() {
  local base_url="${1%/}"
  echo ""
  echo "=== Verifying Live IONOS Deployment: $base_url ==="

  echo "1) Checking /api/v1/health ..."
  local health
  health="$(curl -fsSL "$base_url/api/v1/health")"
  echo "   $health"

  echo "2) Checking /api/v1/public/passports ..."
  local list_json
  list_json="$(curl -fsSL "$base_url/api/v1/public/passports")"
  echo "   Passports endpoint reachable (${#list_json} bytes)."

  echo "3) Checking strict EU Art. 77(2) PUBLIC-only RBAC isolation (no Tier 2/3 leak)..."
  local first_path
  first_path="$(printf '%s' "$list_json" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.passports?.[0]?.gs1Path || '');")"
  if [[ -n "$first_path" ]]; then
    local gs1_json
    gs1_json="$(curl -fsSL "$base_url${first_path}?format=json")"
    printf '%s' "$gs1_json" | node -e "
      const d = JSON.parse(require('fs').readFileSync(0,'utf8'));
      const leaked = (d.fields || []).filter(f => f.accessTier !== 'PUBLIC');
      if (d.accessTierGranted !== 'PUBLIC' || leaked.length > 0) {
        console.error('RBAC LEAK DETECTED!', { accessTierGranted: d.accessTierGranted, leaked });
        process.exit(1);
      }
      console.log('   PASS: accessTierGranted=PUBLIC, fields=' + (d.fields || []).length + ', restrictedLeaks=0');
    "
    echo "4) Checking QR SVG export ($base_url${first_path}/qr?format=svg)..."
    curl -fsSL "$base_url${first_path}/qr?format=svg" | grep -q "<svg"
    echo "   PASS: QR SVG rendered cleanly."
  else
    echo "   (No published passports yet — run with --seed or create one in /portal)"
  fi

  echo ""
  echo "IONOS Verification Complete!"
}

if [[ -n "$VERIFY_URL" ]]; then
  verify_live_site "$VERIFY_URL"
  exit 0
fi

echo "=== Avizaa DPP — Building Production Artifacts Locally ==="
echo "Node: $(node -v) | npm: $(npm -v)"

echo ">>> 1/3 Running backend test suite..."
npm --prefix "$ROOT_DIR/backend" test

echo ">>> 2/3 Building production frontend (frontend/dist)..."
npm --prefix "$ROOT_DIR/frontend" run build

echo ">>> 3/3 Building production backend (backend/dist)..."
npm --prefix "$ROOT_DIR/backend" run build

if [[ "$BUILD_ONLY" == "true" ]]; then
  echo ""
  echo "Build-only complete! Production artifacts ready in:"
  echo "  - $ROOT_DIR/frontend/dist"
  echo "  - $ROOT_DIR/backend/dist"
  exit 0
fi

if [[ -z "$IONOS_HOST" ]]; then
  echo ""
  echo "Error: Specify your IONOS SSH host with --host user@your-ionos-host"
  echo "Example:"
  echo "  ./deploy-ionos.sh --host u123456@home123456.1and1-data.host --dir ~/avizaa-dpp --domain https://dpp.avizaa.com"
  exit 1
fi

echo ""
echo "=== Uploading Production Bundle to $IONOS_HOST:$IONOS_DIR ==="
ssh -p "$IONOS_PORT" "$IONOS_HOST" "mkdir -p $IONOS_DIR/backend $IONOS_DIR/frontend"

if command -v rsync >/dev/null 2>&1; then
  rsync -az --delete -e "ssh -p $IONOS_PORT" \
    "$ROOT_DIR/frontend/dist/" "$IONOS_HOST:$IONOS_DIR/frontend/dist/"
  rsync -az --delete -e "ssh -p $IONOS_PORT" \
    "$ROOT_DIR/backend/dist/" "$IONOS_HOST:$IONOS_DIR/backend/dist/"
  rsync -az -e "ssh -p $IONOS_PORT" \
    "$ROOT_DIR/backend/package.json" \
    "$ROOT_DIR/backend/package-lock.json" \
    "$ROOT_DIR/backend/.env.production.example" \
    "$IONOS_HOST:$IONOS_DIR/backend/"
  rsync -az --delete -e "ssh -p $IONOS_PORT" \
    "$ROOT_DIR/backend/db/" "$IONOS_HOST:$IONOS_DIR/backend/db/"
else
  tar -czf - -C "$ROOT_DIR" \
    frontend/dist \
    backend/dist \
    backend/package.json \
    backend/package-lock.json \
    backend/.env.production.example \
    backend/db \
  | ssh -p "$IONOS_PORT" "$IONOS_HOST" "tar -xzf - -C $IONOS_DIR"
fi

echo ""
echo "=== Installing Pure-JS Production Dependencies on IONOS (npm ci --omit=dev) ==="
ssh -p "$IONOS_PORT" "$IONOS_HOST" "set -e
  cd $IONOS_DIR/backend
  echo 'Remote Node:' \$(node -v)
  npm ci --omit=dev
  if [[ ! -f .env ]]; then
    echo ''
    echo 'ACTION NEEDED: $IONOS_DIR/backend/.env does not exist yet!'
    echo 'Copy .env.production.example to .env, fill in your IONOS MySQL/PG URL, JWT_SECRET, and LLM_API_KEY, then chmod 600 .env.'
  fi
"

if [[ "$RUN_SEED" == "true" ]]; then
  echo ">>> Seeding initial tenant & demo battery passports on IONOS database..."
  ssh -p "$IONOS_PORT" "$IONOS_HOST" "cd $IONOS_DIR/backend && npm run seed:prod"
fi

echo ""
echo "Upload & production install complete!"
echo "Make sure your IONOS Node.js / Passenger / systemd / PM2 process is restarted to load backend/dist/index.js."

if [[ -n "$IONOS_DOMAIN" ]]; then
  echo ""
  read -r -p "Run live HTTPS verification against $IONOS_DOMAIN now? [y/N]: " DO_VERIFY
  if [[ "$DO_VERIFY" =~ ^[Yy]$ ]]; then
    verify_live_site "$IONOS_DOMAIN"
  fi
fi
