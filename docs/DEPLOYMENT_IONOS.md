# IONOS Shared Server Deployment Guide — Avizaa DPP

**Target Environment**: IONOS Shared Linux Web Hosting (`infong` Apache + PHP 8.1+ + MySQL 8/MariaDB) **or** IONOS VPS/Cloud Linux (Node.js 22)  
**Database**: IONOS Managed MySQL 8 / MariaDB 10.6+  
**AI Constraint**: **Zero local ML/LLM models.** All AI calls execute over outbound HTTPS using `LLM_API_KEY` and `LLM_MODEL`.

---

## Quick Deploy — IONOS `infong` Shared Web Hosting (PHP 8 + MySQL, £0 Extra Cost)

Standard IONOS `infong` Shared Web Hosting does **not** include Node.js/Passenger and kills long-running daemons. Use our zero-dependency PHP 8 backend (`backend-php/`) + compiled React SPA (`frontend/dist/`) via [deploy-ionos-shared.sh](../deploy-ionos-shared.sh):

```bash
# 1. Build React frontend & upload to IONOS Shared Hosting (keeps .env & PHP src OUTSIDE web root)
./deploy-ionos-shared.sh \
  --host <IONOS_SSH_USER>@<IONOS_SSH_HOST> \
  --dir /homepages/38/d993195437/htdocs/dpp \
  --domain https://dpp.avizaa.com

# 2. First-time DB + secrets setup on IONOS (via SSH):
ssh <IONOS_SSH_USER>@<IONOS_SSH_HOST>
cd /homepages/38/d993195437/htdocs/dpp/backend-php
cp .env.example .env
nano .env           # Set DB_HOST, DB_NAME, DB_USER, DB_PASS, JWT_SECRET (openssl rand -hex 32), LLM_API_KEY
chmod 600 .env
php bin/seed.php    # Creates tables, loads all 72 EU catalog points, and seeds demo accounts/passports

# 3. In IONOS Control Panel -> Domains & SSL:
#    Point your subdomain (e.g. dpp.avizaa.com) document root to: /dpp/public

# 4. Verify live HTTPS health, QR SVG, and zero RBAC leaks:
./deploy-ionos-shared.sh --verify https://dpp.avizaa.com
```

---

## Alternative — IONOS Node.js / VPS Deployment Prerequisites

1. **IONOS Control Panel → Databases**: Provision a MySQL 8 / MariaDB 10.6+ database (note host, port, database name, username, password).
2. **IONOS Control Panel → Domains & SSL**: Enable the included Wildcard/Let's Encrypt SSL certificate on your passport domain (e.g., `dpp.avizaa.com`). GS1 Digital Link QR codes should always point to `https://`.
3. **SSH Access**: Enable SSH/SFTP in the IONOS Control Panel and verify Node.js 20+ (`node -v`).

---

## 2. Database Schema Provisioning

### Option A: IONOS MySQL / MariaDB (Default Shared Hosting)
```bash
mysql -h <IONOS_DB_HOST> -u <IONOS_DB_USER> -p <IONOS_DB_NAME> < backend/db/schema.mysql.sql
mysql -h <IONOS_DB_HOST> -u <IONOS_DB_USER> -p <IONOS_DB_NAME> < backend/db/seed_catalog.sql
```

### Option B: PostgreSQL 15+
```bash
psql "$DATABASE_URL" -f backend/db/schema.postgres.sql
psql "$DATABASE_URL" -f backend/db/seed_catalog.sql
```

Verify all 72 catalog entries loaded:
```sql
SELECT COUNT(*) AS total_points,
       SUM(CASE WHEN access_tier = 'PUBLIC' THEN 1 ELSE 0 END) AS public_points,
       SUM(CASE WHEN access_tier = 'LEGITIMATE_INTEREST' THEN 1 ELSE 0 END) AS li_points,
       SUM(CASE WHEN access_tier = 'AUTHORITIES' THEN 1 ELSE 0 END) AS auth_points
FROM data_point_catalog;
-- Expected: total_points = 72
```

---

## 3. Build Frontend & Backend Artifacts

Run the build locally or in CI (GitHub Actions / IONOS Deploy Now) so the shared server never needs heavy build-time RAM:

```bash
# 1. Build static mobile-first frontend
cd frontend
npm ci
npm run build
# Outputs static HTML/CSS/JS to frontend/dist/

# 2. Build TypeScript backend
cd ../backend
npm ci
npm run build
# Outputs compiled Node.js app to backend/dist/
```

Upload to your IONOS workspace (e.g., `~/avizaa-dpp/`):
- `backend/dist/`
- `backend/package.json` & `backend/package-lock.json`
- `backend/db/`
- `frontend/dist/` (copied or symlinked to `backend/public/` so Express can serve the SPA seamlessly on `/01/:gtin/10/:batch/21/:serial` HTML requests)

Install production-only Node dependencies on IONOS:
```bash
cd ~/avizaa-dpp/backend
npm ci --omit=dev
```

---

## 4. Environment Configuration (`backend/.env`)

Create `~/avizaa-dpp/backend/.env` with `chmod 600 .env` (never commit `.env` to Git):

```ini
NODE_ENV=production
PORT=3000
APP_BASE_URL=https://dpp.avizaa.com

# Database (mysql2 or pg)
DB_DIALECT=mysql2
DATABASE_URL=mysql://<USER>:<PASSWORD>@<IONOS_DB_HOST>:3306/<DB_NAME>

# Auth (generate with: openssl rand -hex 32)
JWT_SECRET=<64-char-hex-secret>
JWT_EXPIRES_IN=8h

# External LLM API (NO local ML models on IONOS)
LLM_API_KEY=<your-external-llm-api-key>
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1

# Security & Uploads
CORS_ORIGIN=https://dpp.avizaa.com
MAX_PDF_UPLOAD_MB=10
```

---

## 5. Routing GS1 Digital Links & API on IONOS Apache (`.htaccess`)

If your IONOS shared plan uses Apache in front of your Node.js app (or Passenger/reverse proxy), place the following `.htaccess` in your web root to enforce HTTPS and forward `/01/...` and `/api/v1/...` to the Node process while serving static assets directly:

```apache
RewriteEngine On

# Force HTTPS for GS1 Digital Link compliance & token safety
RewriteCond %{HTTPS} !=on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# Forward API and GS1 Digital Link routes to Node.js backend
RewriteRule ^api/(.*)$ http://127.0.0.1:3000/api/$1 [P,L]
RewriteRule ^01/(.*)$ http://127.0.0.1:3000/01/$1 [P,L]

# Serve static SPA assets or fall back to index.html
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ index.html [L]
```

> [!NOTE]
> If your IONOS plan uses Phusion Passenger for Node.js, point the Passenger Startup File directly to `backend/dist/index.js` and configure `FRONTEND_DIST_PATH=../frontend/dist` so Express handles both static assets and GS1 HTML/JSON content negotiation in a single lightweight process.

---

## 6. One-Command Deployment from Your Mac Mini (`deploy-ionos.sh`)

Instead of uploading files manually, run [deploy-ionos.sh](../deploy-ionos.sh) from your local machine (which builds locally so IONOS uses zero build-time RAM, uploads `frontend/dist` and `backend/dist`, and runs pure-JS `npm ci --omit=dev` with zero `node-gyp` / C++ build tools):

```bash
# 1. Dry-run local tests + production build
./deploy-ionos.sh --build-only

# 2. Deploy to IONOS via SSH (add --seed on first deploy to create demo accounts & passports)
./deploy-ionos.sh \
  --host <IONOS_SSH_USER>@<IONOS_SSH_HOST> \
  --dir ~/avizaa-dpp \
  --domain https://dpp.avizaa.com \
  --seed

# 3. Verify live HTTPS health, QR SVG, and Art. 77(2) PUBLIC-only RBAC isolation
./deploy-ionos.sh --verify https://dpp.avizaa.com
```

See [backend/.env.production.example](../backend/.env.production.example) for the ready-to-fill production `.env` template (including the Google AI Studio `gemini-3.5-flash-lite` preset).

---

## 7. Post-Deployment Verification & Mobile App Cutover

1. **Health Check**: `curl -s https://dpp.avizaa.com/api/v1/health` returns `{"status":"ok","db":"connected"}`.
2. **Public GS1 Resolution**: `curl -s "https://dpp.avizaa.com/01/<gtin>/10/<batch>/21/<serial>?format=json"` returns `accessTierGranted: "PUBLIC"` and **zero** fields with `accessTier` of `LEGITIMATE_INTEREST` or `AUTHORITIES`.
3. **QR Export**: Open `https://dpp.avizaa.com/01/<gtin>/10/<batch>/21/<serial>/qr?format=svg` in a browser and scan with the Avizaa DPP Flutter app or phone camera.
4. **External LLM Connectivity**: Verify PDF extraction and Repair/Disposal Chat return live responses using `LLM_API_KEY` and `LLM_MODEL` (check outbound HTTPS port 443).
5. **Connect the Flutter Mobile App**: Open the **Server** tab in the Avizaa DPP mobile app and set **API Base URL** to `https://dpp.avizaa.com` (or build a production APK with `flutter build apk --release --dart-define=AVIZAA_API_URL=https://dpp.avizaa.com`).
6. **Backups**: Enable daily automated MySQL snapshots in IONOS Control Panel and retain `audit_logs` for EU Battery Regulation traceability.

