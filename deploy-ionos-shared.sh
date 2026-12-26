#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Avizaa DPP — IONOS Shared Web Hosting (infong / Apache + PHP 8 + MySQL) Deployer
# Runs from your Mac Mini; uploads React frontend/dist + zero-dependency PHP 8 API.
#
# Layout created on IONOS (e.g. /homepages/38/d993195437/htdocs/dpp):
#   <REMOTE_DIR>/public/       <- Point your IONOS domain (dpp.avizaa.com) HERE!
#     ├── index.html & assets/ (compiled React Web Portal)
#     ├── api.php              (PHP 8 front controller)
#     └── .htaccess            (HTTPS + Authorization header + GS1/API/SPA routing)
#   <REMOTE_DIR>/backend-php/  <- Safely OUTSIDE web root!
#     ├── .env                 (your IONOS MySQL + Gemini secrets, chmod 600)
#     ├── src/                 (zero-dependency PHP 8 backend)
#     ├── bin/seed.php         (CLI DB initializer & demo seeder)
#     └── db/                  (schema.mysql.sql & seed_catalog.sql)
#
# Usage:
#   ./deploy-ionos-shared.sh --host u115191352@home.... --dir /homepages/38/d993195437/htdocs/dpp --domain https://dpp.avizaa.com [--seed]
#   ./deploy-ionos-shared.sh --verify https://dpp.avizaa.com
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TOOLS_NODE="$ROOT_DIR/.tools/node/bin"
[[ -d "$TOOLS_NODE" ]] && export PATH="$TOOLS_NODE:$PATH"

IONOS_HOST="${IONOS_HOST:-}"
IONOS_DIR="${IONOS_DIR:-/kunden/homepages/38/d993195437/htdocs/avizaa/dpp}"
IONOS_DOMAIN="${IONOS_DOMAIN:-}"
IONOS_PORT="${IONOS_PORT:-22}"
RUN_SEED=false
VERIFY_URL=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --host)   IONOS_HOST="$2"; shift 2 ;;
    --dir)    IONOS_DIR="$2"; shift 2 ;;
    --domain) IONOS_DOMAIN="$2"; shift 2 ;;
    --port)   IONOS_PORT="$2"; shift 2 ;;
    --seed)   RUN_SEED=true; shift ;;
    --verify) VERIFY_URL="$2"; shift 2 ;;
    -h|--help)
      sed -n '3,24p' "$0"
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
  echo "=== Verifying Live IONOS Shared Deployment: $base_url ==="

  echo "1) Checking /api/v1/health ..."
  local health
  health="$(curl -fsSL "$base_url/api/v1/health")"
  echo "   $health"

  echo "2) Checking /api/v1/public/passports ..."
  local list_json
  list_json="$(curl -fsSL "$base_url/api/v1/public/passports")"
  echo "   Passports response (${#list_json} bytes)."

  echo "3) Checking strict EU Art. 77(2) PUBLIC-only RBAC isolation..."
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
    echo "   PASS: Scannable QR SVG rendered cleanly."
  else
    echo "   (No published passports yet — run with --seed on IONOS)"
  fi

  echo ""
  echo "Live IONOS Shared Verification Passed!"
}

if [[ -n "$VERIFY_URL" ]]; then
  verify_live_site "$VERIFY_URL"
  exit 0
fi

if [[ -z "$IONOS_HOST" ]]; then
  echo "Error: Provide your IONOS SSH login via --host user@host"
  echo "Example:"
  echo "  ./deploy-ionos-shared.sh --host u115191352@accessXXXX.webspace-data.io --dir /kunden/homepages/38/d993195437/htdocs/avizaa/dpp --domain https://dpp.avizaa.com"
  exit 1
fi

echo "=== 1/3 Building React Production Frontend (frontend/dist) ==="
npm --prefix "$ROOT_DIR/frontend" run build

echo ""
echo "=== 2/3 Uploading Frontend + PHP 8 Backend to $IONOS_HOST:$IONOS_DIR ==="
ssh -p "$IONOS_PORT" "$IONOS_HOST" "mkdir -p '$IONOS_DIR/public' '$IONOS_DIR/backend-php/src' '$IONOS_DIR/backend-php/bin' '$IONOS_DIR/backend-php/db'"

# Upload React SPA static build into <IONOS_DIR>/public/
rsync -az --delete --exclude='api.php' --exclude='.htaccess' \
  -e "ssh -p $IONOS_PORT" \
  "$ROOT_DIR/frontend/dist/" "$IONOS_HOST:$IONOS_DIR/public/"

# Upload Apache .htaccess + PHP front controller into <IONOS_DIR>/public/
rsync -az -e "ssh -p $IONOS_PORT" \
  "$ROOT_DIR/backend-php/public/.htaccess" \
  "$ROOT_DIR/backend-php/public/api.php" \
  "$IONOS_HOST:$IONOS_DIR/public/"

# Upload PHP 8 backend source, seeder, Deny-All .htaccess, env template, and MySQL schema
rsync -az --delete -e "ssh -p $IONOS_PORT" \
  "$ROOT_DIR/backend-php/src/" "$IONOS_HOST:$IONOS_DIR/backend-php/src/"
rsync -az --delete -e "ssh -p $IONOS_PORT" \
  "$ROOT_DIR/backend-php/bin/" "$IONOS_HOST:$IONOS_DIR/backend-php/bin/"
rsync -az -e "ssh -p $IONOS_PORT" \
  "$ROOT_DIR/backend-php/.htaccess" \
  "$ROOT_DIR/backend-php/.env.example" \
  "$IONOS_HOST:$IONOS_DIR/backend-php/"
rsync -az -e "ssh -p $IONOS_PORT" \
  "$ROOT_DIR/backend/db/schema.mysql.sql" \
  "$ROOT_DIR/backend/db/seed_catalog.sql" \
  "$IONOS_HOST:$IONOS_DIR/backend-php/db/"

echo ""
echo "=== 3/3 Checking Remote PHP 8 Environment on IONOS ==="
ssh -p "$IONOS_PORT" "$IONOS_HOST" "set -e
  PHP_BIN=\$(which php8.3 php8.2 php8.1 php 2>/dev/null | head -n 1 || true)
  echo \"Remote PHP: \$PHP_BIN (\$(\$PHP_BIN -v 2>/dev/null | head -n 1))\"
  if [[ ! -f '$IONOS_DIR/backend-php/.env' ]]; then
    echo ''
    echo 'ACTION REQUIRED (First-time setup):'
    echo \"  1. ssh $IONOS_HOST\"
    echo \"  2. cp $IONOS_DIR/backend-php/.env.example $IONOS_DIR/backend-php/.env\"
    echo \"  3. nano $IONOS_DIR/backend-php/.env   # Fill IONOS DB_HOST/DB_NAME/DB_USER/DB_PASS, JWT_SECRET, LLM_API_KEY\"
    echo \"  4. chmod 600 $IONOS_DIR/backend-php/.env\"
    echo \"  5. \$PHP_BIN $IONOS_DIR/backend-php/bin/seed.php\"
    echo \"  6. In IONOS Control Panel -> Domains -> point your subdomain to: $IONOS_DIR/public\"
  elif [[ '$RUN_SEED' == 'true' ]]; then
    \"\$PHP_BIN\" '$IONOS_DIR/backend-php/bin/seed.php'
  fi
"

if [[ -n "$IONOS_DOMAIN" ]]; then
  echo ""
  read -r -p "Run live HTTPS verification against $IONOS_DOMAIN now? [y/N]: " DO_VERIFY
  if [[ "$DO_VERIFY" =~ ^[Yy]$ ]]; then
    verify_live_site "$IONOS_DOMAIN"
  fi
fi
