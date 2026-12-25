# Avizaa DPP — EU Digital Battery Passport Platform

**Avizaa DPP** (Avizaa LTD) is a multi-tenant Digital Battery Passport platform compliant with **Regulation (EU) 2023/1542** (European Commission Guidance Document v5, Dec 2026) targeting the **18 February 2027** deadline and lightweight **IONOS shared server** deployment.

## Key Capabilities (Phase 1 MVP)
- **71 Regulated Data Points + Voluntary Point 72**: Multi-tenant SQL schema compatible with MySQL 8 / MariaDB 10.6+ and PostgreSQL 15+.
- **Strict 3-Tier RBAC (Article 77(2))**: `PUBLIC` (unauthenticated GS1 scans), `LEGITIMATE_INTEREST` (repairers, recyclers, second-life operators), and `AUTHORITIES` (market surveillance & notified bodies) with SQL + serializer double-guard isolation.
- **GS1 Digital Link & QR Export**: Resolves `/01/{gtin}/10/{batch}/21/{serial}` in mobile-first HTML or JSON plus SVG/PNG QR export.
- **External LLM PDF-to-JSON Extractor & Compliance Gap Report**: Zero local ML models; delegates via `LLM_API_KEY` & `LLM_MODEL`, enforces BMS State of Health points `62–66`, and keeps points `17–23` & `45` dormant for Feb 2027.
- **Mobile-First Public Passport UI & Repair/Disposal AI Chat**: Tier-grounded assistant with graceful fallback when `LLM_API_KEY` is unconfigured.

## Quick Start on macOS (Including External Hard Disk)

1. Ensure **Node.js 20+ or 22 LTS** is installed (`node -v`).
2. Clone the repository onto your external drive:
   ```bash
   cd /Volumes/<YourExternalDriveName>
   git clone https://github.com/avizaaltd-ctrl/dpp.git
   cd dpp
   ```
3. Run the **hands-free Auto-Sync & Voice Dev Runner** (installs portable Node 22 on your external drive, runs tests, starts both servers, and automatically pulls + reinstalls + restarts whenever new commits are pushed to `origin/main`):
   ```bash
   ./auto-sync-local.sh          # Spoken macOS status updates (use --quiet to mute)
   ```
   *(Or use `./start-local.sh` for a single manual run without Git polling.)*
4. Open `http://localhost:5173` in Safari or Chrome.
5. Press `Ctrl+C` in Terminal when finished — both servers stop cleanly so you can safely eject your external hard disk.

### Seeded Local Demo Accounts
| Tier / Role | Email | Password |
| :--- | :--- | :--- |
| **Tenant Admin** (`Avizaa Energy Systems GmbH`) | `admin@avizaa.com` | `AvizaaAdmin!2027` |
| **Legitimate Interest** (Repairer / Recycler) | `repairer@eurofix.eu` | `RepairUser!2027` |
| **Authorities** (Market Surveillance / Notified Body) | `inspector@msa.europa.eu` | `Authority!2027` |

### Optional: Enable Live External LLM Extraction & Chat Locally
Edit `backend/.env` and set your external LLM API key and model:
```ini
LLM_API_KEY=your-api-key
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1
```

## Documentation
- [Product Requirements (PRD)](docs/PRD.md)
- [Entity Relationship Diagram & Data Model (ERD)](docs/ERD.md)
- [REST API Specification](docs/API.md)
- [IONOS Shared Server Deployment Guide](docs/DEPLOYMENT_IONOS.md)
