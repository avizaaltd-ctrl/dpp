# Product Requirements Document (PRD) — Avizaa DPP

**Product**: Avizaa Digital Product Passport (Avizaa DPP)  
**Owner**: Avizaa LTD  
**Phase**: Phase 1 MVP  
**Regulatory Baseline**: Regulation (EU) 2023/1542 (EU Battery Regulation) — European Commission Guidance Document Version 5 (23 December 2026)  
**Compliance Deadline**: **18 February 2027**  
**Target Hosting**: IONOS Shared Linux Server (MySQL/MariaDB or PostgreSQL, no local ML models)

---

## 1. Executive Summary

From **18 February 2027**, every electric vehicle (EV) battery, light means of transport (LMT) battery, and industrial battery with a capacity greater than 2 kWh placed on the EU market or put into service must carry an interoperable, machine-readable Digital Battery Passport linked via a QR code carrying a unique identifier (Article 77, Annex XIII).

**Avizaa DPP** is a multi-tenant SaaS compliance platform built by **Avizaa LTD** enabling battery manufacturers, importers, and economic operators to:
1. Author, manage, and publish compliant EU Battery Passports covering all **71 regulated data points + Data point 72 (voluntary data)**.
2. Enforce strict **3-tier Role-Based Access Control (Article 77(2))** so restricted data is never leaked to unauthenticated callers.
3. Resolve passports via standard **GS1 Digital Link** URLs (`/01/{gtin}/10/{batch}/21/{serial}`) with mobile-first rendering and QR code export.
4. Accelerate onboarding using an **external LLM PDF-to-JSON datasheet extractor** paired with an automated **18 February 2027 Compliance Gap Report**.
5. Empower consumers, repairers, and recyclers with an embedded **Repair & Disposal AI Chat widget** strictly scoped to the caller's access tier.

---

## 2. Regulatory Scope & Eligibility

| Battery Category | In-Scope for Battery Passport? | Regulatory Notes |
| :--- | :--- | :--- |
| **EV Battery** (`EV`) | **Yes** (Mandatory from 18 Feb 2027) | Includes EV-specific State of Certified Energy (Point 61) & exhaustion threshold (Point 33). |
| **LMT Battery** (`LMT`) | **Yes** (Mandatory from 18 Feb 2027) | E-bikes, e-scooters. Includes BMS State of Health Points 62–66. |
| **Industrial Battery > 2 kWh** (`INDUSTRIAL_GT_2KWH`) | **Yes** (Mandatory from 18 Feb 2027) | Points 62–66 mandatory when battery has a BMS (stationary BESS / BMS-equipped packs). |
| **Portable Battery** (`PORTABLE`) | **Exempt** | Covered by separate EU QR labeling rules; rejected by passport creation API with guidance. |
| **SLI Battery** (`SLI`) | **Exempt** | Conventional automotive starting, lighting, ignition batteries; rejected by passport creation API. |
| **Industrial Battery <= 2 kWh** | **Exempt** | Below 2 kWh threshold; rejected with explanatory regulatory message. |

### Guidance v5 Field Governance Rules (18 February 2027)
- **71 Regulated Data Points + Point 72 (Voluntary)**: Catalog-driven schema guarantees full regulatory traceability and zero schema drift.
- **BMS State of Health (Points 62–66)**: Enforced as mandatory whenever `has_bms = true` (LMT batteries and BMS-equipped industrial batteries).
- **Dormant / Post-Feb 2027 Fields**:
  - **Carbon Footprint Declaration & Label (Points 17–18)**: Stored in schema as dormant/optional for Feb 2027 awaiting Commission implementing act format.
  - **Responsible Sourcing / Due Diligence (Point 19)**: Dormant/optional for Feb 2027 (Article 52(3) / Article 48(1) timeline).
  - **Recycled Content Shares — Cobalt, Lithium, Nickel, Lead (Points 20–23)**: Dormant/optional for Feb 2027 (Article 8 phase-in).
  - **Printable Instructions for Use (Point 45)**: Dormant/on hold pending Omnibus adoption.
- **Document Integrity Verification**: Linked regulatory documents (Point 43 EU Declaration of Conformity, Points 47–49 spare parts/dismantling/safety, Point 50 test reports) store both a web URL and a SHA-256 integrity hash.

---

## 3. Personas & Strict 3-Tier Access Control (Article 77(2))

Every passport field carries an explicit `access_tier` flag. Unauthenticated requests **never** receive `LEGITIMATE_INTEREST` or `AUTHORITIES` fields.

| Tier / Role | Authentication | Accessible Data Points | Primary Workflows |
| :--- | :--- | :--- | :--- |
| **`PUBLIC`** (Consumers, End-Users, Public Scanners) | None required | **Points 1–45** (+ public Point 72 voluntary fields) | Scan QR / GS1 Digital Link on mobile; inspect safety, chemistry, markings, Art. 74 waste disposal info; use Public Repair & Disposal AI Chat. |
| **`LEGITIMATE_INTEREST`** (Repairers, Recyclers, Refurbishers, Second-Life Operators) | Login required (JWT) | **`PUBLIC` + Points 46–49 & 51–71** | Inspect detailed cathode/anode/electrolyte composition, spare parts, exploded dismantling steps, safety measures, individual SoH (61–66), and telemetry (68–71); use Repair-mode AI Chat. |
| **`AUTHORITIES`** (Market Surveillance Authorities, Notified Bodies, EU Commission) | Login required (JWT) | **`PUBLIC` + Points 46–50 & 51–71** | Audit compliance test reports (Point 50), verify document SHA-256 hashes, inspect dismantling & SoH records. |
| **`TENANT_ADMIN` / `TENANT_EDITOR`** (Economic Operators / Manufacturers) | Login required (JWT + `tenant_id`) | Full read/write strictly within own `tenant_id` | Create battery models & passports, upload datasheets for LLM extraction, run Compliance Gap Reports, publish passports, export GS1 QR codes. |

---

## 4. Phase 1 Functional Requirements

### FR-1: Multi-Tenant Organization & Auth Management
- Tenant registration and user authentication via signed JWTs containing `sub`, `tenant_id`, `role`, and `access_tier`.
- Strict `tenant_id` isolation across every database query and API mutation; Tenant A cannot read, mutate, or run extraction jobs against Tenant B passports.

### FR-2: GS1 Digital Link Resolution & QR Code Export
- Canonical URI format: `/01/{gtin}/10/{batch}/21/{serial}`.
- Content negotiation on the canonical route:
  - Browser (`Accept: text/html`) → mobile-first Public Passport web view.
  - Machine client (`Accept: application/json` or `?format=json`) → structured JSON passport payload filtered strictly by caller's `access_tier`.
- Dedicated QR code endpoint (`/01/{gtin}/10/{batch}/21/{serial}/qr?format=svg|png`) generating scan-ready QR codes encoding the full canonical GS1 Digital Link URL.

### FR-3: External LLM PDF-to-JSON Extractor
- Economic operators upload battery specification sheets or compliance PDFs (up to 10 MB).
- Text is extracted purely in-process using lightweight JavaScript (`pdf-parse` — no local ML models or GPU dependencies).
- Extracted text is dispatched via HTTPS to an external LLM API configured exclusively through environment variables (`LLM_API_KEY`, `LLM_MODEL`, optional `LLM_BASE_URL`).
- LLM output is validated against the 72-point Zod schema and returned with per-field confidence and unmapped warnings so operators can review before saving.

### FR-4: Compliance Gap Report Generator
- Deterministic rules engine evaluates any passport (or freshly extracted draft) against Guidance v5 rules for **18 February 2027**:
  - Calculates overall **Feb 2027 Readiness Score (%)**.
  - Identifies missing **Mandatory** fields by battery category (`EV`, `LMT`, `INDUSTRIAL_GT_2KWH`).
  - Flags missing **BMS State of Health fields (62–66)** whenever `has_bms = true`.
  - Reports missing SHA-256 document integrity hashes for Points 43 and 47–50.
  - Separately lists **Dormant for Feb 2027** fields (17–23, 45) as informational so readiness scores reflect true launch-day compliance.

### FR-5: Mobile-First Public Passport UI & Repair/Disposal AI Chat Widget
- Responsive, high-contrast mobile-first UI optimized for QR code scanning on smartphones (`375px` viewport baseline scaling to desktop).
- Includes live QR code export modal (SVG/PNG), access-tier login drawer to demonstrate RBAC elevation (`PUBLIC` → `LEGITIMATE_INTEREST` → `AUTHORITIES`), and clean Annex XIII section grouping.
- Embedded **Repair & Disposal AI Chat widget** answers natural-language questions grounded exclusively in the battery passport fields permitted for the user's current `access_tier`.

---

## 5. Non-Functional Requirements (IONOS Shared Server)

- **Zero Local AI/ML Footprint**: Strictly prohibits PyTorch, ONNX, Ollama, HuggingFace Transformers, or native ML runtimes on the server.
- **Database Portability**: SQL schema and query layer compatible with both **MySQL 8 / MariaDB 10.6+** (IONOS default) and **PostgreSQL 15+**.
- **Security**: Passwords hashed with `bcryptjs`; JWT signing via `JWT_SECRET`; parameterized queries everywhere; strict HTTP security headers (`helmet`); CORS allowlist; immutable audit logging of restricted-tier access.
- **Performance**: Public GS1 Digital Link resolution responds in `< 200 ms` p95 on standard IONOS shared hosting; static frontend assets gzipped/cache-busted.
