# REST API Specification — Avizaa DPP

**Base URL**: `https://<your-ionos-domain>`  
**API Prefix**: `/api/v1`  
**GS1 Digital Link Prefix**: `/01/{gtin}/10/{batch}/21/{serial}`  
**Authentication**: `Authorization: Bearer <JWT>` (optional on public GS1 & chat endpoints; mandatory on tenant & elevated endpoints)

---

## 1. Security & Tier Visibility Contract

| Caller State | Effective Tier | Visible Fields |
| :--- | :--- | :--- |
| Unauthenticated | `PUBLIC` | `access_tier = 'PUBLIC'` ONLY. `LEGITIMATE_INTEREST` and `AUTHORITIES` fields are **never** returned in HTTP payloads or LLM prompts. |
| Authenticated (`LEGITIMATE_INTEREST`) | `LEGITIMATE_INTEREST` | `PUBLIC` + `LEGITIMATE_INTEREST` (Points 1–49, 51–71, authorized Point 72). Point 50 is excluded. |
| Authenticated (`AUTHORITIES`) | `AUTHORITIES` | `PUBLIC` + `LEGITIMATE_INTEREST` + `AUTHORITIES` (Points 1–72). |
| Authenticated (`TENANT_ADMIN` / `TENANT_EDITOR`) | Own Tenant Full | Full read/write strictly for records matching JWT `tenant_id`. |

All restricted-tier reads write an entry to `audit_logs`.

---

## 2. Authentication Endpoints

### `POST /api/v1/auth/register-tenant`
Creates a new organization tenant and initial `TENANT_ADMIN` user.

**Request**
```json
{
  "tenantName": "NordicCell GmbH",
  "tenantSlug": "nordiccell",
  "eoriNumber": "DE123456789012345",
  "adminEmail": "compliance@nordiccell.eu",
  "password": "StrongPassword!2027"
}
```
**Response `201 Created`**
```json
{
  "token": "<jwt>",
  "tenant": { "id": "...", "slug": "nordiccell", "name": "NordicCell GmbH" },
  "user": { "id": "...", "email": "compliance@nordiccell.eu", "role": "TENANT_ADMIN", "accessTier": "AUTHORITIES" }
}
```

### `POST /api/v1/auth/login`
Authenticates any registered user (`TENANT_ADMIN`, `TENANT_EDITOR`, `LEGITIMATE_INTEREST`, `AUTHORITIES`).

**Request**
```json
{
  "email": "repairer@greenfix.eu",
  "password": "Password123!"
}
```
**Response `200 OK`**
```json
{
  "token": "<jwt>",
  "user": {
    "id": "...",
    "tenantId": null,
    "email": "repairer@greenfix.eu",
    "role": "LEGITIMATE_INTEREST",
    "accessTier": "LEGITIMATE_INTEREST",
    "organizationName": "GreenFix EV Repair"
  }
}
```

### `GET /api/v1/auth/me`
Requires Bearer JWT. Returns current identity, `tenantId`, `role`, and `accessTier`.

---

## 3. GS1 Digital Link Resolver & QR Export

### `GET /01/:gtin/10/:batch/21/:serial`
Resolves a published EU Battery Passport using the GS1 Digital Link standard.

- **Query Parameters**:
  - `format=json` — Forces JSON response even from browser requests.
  - `includeDormant=true|false` (default `false`) — Includes dormant Feb 2027 placeholder metadata (Points 17–23, 45).
- **Content Negotiation**:
  - `Accept: text/html` (without `?format=json`) → Serves the mobile-first Public Passport web application.
  - `Accept: application/json` or `?format=json` → Returns structured JSON strictly filtered to caller's `accessTier`.

**Response `200 OK` (Unauthenticated — `PUBLIC` tier only)**
```json
{
  "gs1DigitalLink": "https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142",
  "accessTierGranted": "PUBLIC",
  "passport": {
    "id": "...",
    "uniqueIdentifier": "urn:avizaa:dpp:04012345678901:BATCH2027A:SN000142",
    "gtin": "04012345678901",
    "batchLot": "BATCH2027A",
    "serialNumber": "SN000142",
    "batteryCategory": "LMT",
    "capacityKwh": 0.72,
    "hasBms": true,
    "batteryStatus": "original",
    "publishedAt": "2026-12-22T12:00:00.000Z"
  },
  "fields": [
    {
      "pointNumber": 1,
      "code": "unique_identifier",
      "label": "Unique identifier",
      "section": "IDENTIFICATION",
      "accessTier": "PUBLIC",
      "value": "urn:avizaa:dpp:04012345678901:BATCH2027A:SN000142"
    }
  ],
  "restrictedTiersAvailable": ["LEGITIMATE_INTEREST", "AUTHORITIES"]
}
```

### `GET /01/:gtin/10/:batch/21/:serial/qr`
Generates a scannable QR code encoding the canonical GS1 Digital Link URL.

- **Query Parameters**:
  - `format=svg|png` (default `svg`)
  - `size=256..1024` (default `320`, PNG pixel width)
- **Response `200 OK`**: `image/svg+xml` or `image/png`.

---

## 4. Tenant-Scoped Passport Management

All routes under `/api/v1/passports` require a valid JWT and enforce `tenant_id = req.auth.tenantId`.

### `GET /api/v1/passports`
Lists all passports belonging exclusively to the caller's tenant.

### `POST /api/v1/passports`
Creates a battery model (if new) and an individual battery passport.

**Regulatory Scope Validation**:
- Rejects `PORTABLE` and `SLI` with `422 Unprocessable Entity` explaining separate QR rules.
- Rejects `INDUSTRIAL_GT_2KWH` when `capacityKwh <= 2` with `422 Unprocessable Entity`.

**Request**
```json
{
  "gtin": "04012345678901",
  "modelCode": "AVZ-LMT-720",
  "modelName": "Avizaa Urban E-Bike Pack 720Wh",
  "batteryCategory": "LMT",
  "capacityKwh": 0.72,
  "isRechargeable": true,
  "isStationaryBess": false,
  "hasBms": true,
  "batchLot": "BATCH2027A",
  "serialNumber": "SN000142",
  "batteryStatus": "original",
  "isPublished": true,
  "fields": [
    { "pointNumber": 3, "value": "Avizaa Mobility GmbH" },
    { "pointNumber": 12, "value": "Li-ion NMC 811" }
  ]
}
```

### `GET /api/v1/passports/:id`
Returns a tenant-owned passport with all fields belonging to `req.auth.tenantId`. Returns `404 Not Found` if owned by another tenant (preventing tenant enumeration).

### `PUT /api/v1/passports/:id/fields`
Upserts one or more data point values (`pointNumber` 1–72) for a tenant-owned passport. Automatically stamps the authoritative `access_tier` from `data_point_catalog` (only Point 72 permits a custom `accessTier`).

### `GET /api/v1/catalog`
Returns all 72 EU Battery Passport Guidance v5 catalog definitions (public regulatory metadata).

---

## 5. External LLM PDF-to-JSON Extractor & Compliance Gap Report

### `POST /api/v1/extract/pdf`
Requires `TENANT_ADMIN` or `TENANT_EDITOR`. Accepts `multipart/form-data`:
- `file`: PDF battery datasheet / compliance dossier (max 10 MB).
- `batteryCategory`: `EV | LMT | INDUSTRIAL_GT_2KWH`.
- `hasBms`: `true | false`.
- `passportId` (optional): If provided, verifies tenant ownership and records the job against that passport.

**Behavior**:
1. Extracts text via pure-JS `pdf-parse` (zero local ML models).
2. Calls external LLM API using `LLM_API_KEY`, `LLM_MODEL`, and `LLM_BASE_URL`.
3. Validates structured JSON output against the 72-point catalog.
4. Returns extracted fields plus an immediate **Feb 2027 Compliance Gap Report**.

**Response `200 OK`**
```json
{
  "jobId": "...",
  "llmModel": "gpt-4o-mini",
  "extractedFields": [
    { "pointNumber": 10, "code": "weight", "value": 4.2, "unit": "kg", "confidence": 0.94 }
  ],
  "unmappedNotes": ["Cell supplier batch code noted on page 3"],
  "gapReport": {
    "deadline": "2027-02-18",
    "batteryCategory": "LMT",
    "hasBms": true,
    "readinessScorePercent": 61,
    "summary": {
      "requiredCount": 49,
      "populatedRequiredCount": 30,
      "missingMandatoryCount": 14,
      "missingBmsCount": 5,
      "missingIntegrityHashCount": 3,
      "dormantFeb2027Count": 8
    },
    "missingMandatory": [],
    "missingBmsFields": [],
    "missingDocumentIntegrityHashes": [],
    "dormantFeb2027": []
  }
}
```

### `GET /api/v1/passports/:id/gap-report`
Requires `TENANT_ADMIN`, `TENANT_EDITOR`, or `AUTHORITIES`. Evaluates a persisted passport deterministically against Guidance v5 rules (enforcing BMS Points 62–66 and keeping Points 17–23 & 45 dormant for Feb 2027).

---

## 6. Repair & Disposal AI Chat Endpoint

### `POST /api/v1/passports/:gtin/:batch/:serial/chat`
Optional Bearer JWT. Answers repair, safety, and end-of-life disposal questions via the configured external LLM (`LLM_API_KEY`, `LLM_MODEL`).

- **Strict Grounding & Privacy**: The backend loads **only** fields permitted by the caller's resolved `accessTier` before constructing the LLM system prompt. Unauthenticated users can never prompt-inject or extract `LEGITIMATE_INTEREST` or `AUTHORITIES` data because those fields are never passed to the LLM.

**Request**
```json
{
  "message": "What fire extinguishing agent should I use and how do I recycle this pack?",
  "history": []
}
```
**Response `200 OK`**
```json
{
  "accessTierUsed": "PUBLIC",
  "reply": "Based on this passport's public safety data (Point 14), use a Class D dry powder or CO2 extinguishing agent...",
  "citedPoints": [12, 13, 14, 44]
}
```


---

## 7. Exportable Compliance Gap Report (PDF & CSV)

### `GET /api/v1/passports/:id/gap-report/export?format=pdf|csv`
Requires `TENANT_ADMIN`, `TENANT_EDITOR` (strictly scoped to caller's `tenant_id`), or `AUTHORITIES` (published passports).
- `format=pdf` (default): Downloads a branded multi-page **Avizaa DPP EU Readiness Audit Report** (`application/pdf`, pure-JS `pdfkit`).
- `format=csv`: Downloads an RFC-4180 CSV spreadsheet (`text/csv`) listing missing mandatory fields, missing BMS SoH (`62–66`), missing SHA-256 hashes, and dormant Feb 2027 fields (`17–23`, `45`).

### `POST /api/v1/gap-report/export?format=pdf|csv`
Requires `TENANT_ADMIN`, `TENANT_EDITOR`, or `AUTHORITIES`. Exports a branded PDF or CSV directly from a preliminary `ComplianceGapReport` JSON payload (such as right after PDF datasheet extraction).

---

## 8. Live BMS Telemetry Ingestion API

### `POST /api/v1/bms/telemetry`
Requires authenticated `TENANT_ADMIN` or `TENANT_EDITOR` with strict multi-tenant isolation (`tenant_id`).
Identifies the target battery strictly within the caller's tenant via `passportId` **or** GS1 triple (`gtin`, `batchLot`, `serialNumber`).

- Updates Annex XIII Point 4 dynamic performance (`51–58`), EV SOCE (`61`), BMS State of Health (`62–66`), battery status (`67`), and usage telemetry (`68–71`).
- Automatically stamps `source = 'BMS_SYNC'` and enforces `access_tier = 'LEGITIMATE_INTEREST'` (never leaked on unauthenticated `PUBLIC` requests).
- Records an immutable `BMS_TELEMETRY_INGESTED` entry in `audit_logs` and returns the recalculated 18 February 2027 Compliance Gap Report.

**Request**
```json
{
  "gtin": "04012345678901",
  "batchLot": "BATCH2027A",
  "serialNumber": "SN000142",
  "remainingCapacityAh": 19.2,
  "remainingPowerW": 705,
  "remainingRoundTripEfficiencyPct": 93.5,
  "selfDischargeRatePctPerMonth": 1.7,
  "ohmicResistanceOhm": 0.051,
  "batteryStatus": "original",
  "chargeDischargeCycles": 84,
  "operatingEnvironment": { "avgTempC": 21.4, "minRecordedC": 3.2, "maxRecordedC": 37.9 },
  "stateOfCharge": { "currentSocPct": 82, "deepDischargeEvents": 0 }
}
```
**Response `200 OK`**
```json
{
  "passportId": "...",
  "uniqueIdentifier": "urn:avizaa:dpp:04012345678901:BATCH2027A:SN000142",
  "gs1Path": "/01/04012345678901/10/BATCH2027A/21/SN000142",
  "source": "BMS_SYNC",
  "accessTierEnforced": "LEGITIMATE_INTEREST",
  "updatedPoints": [62, 63, 64, 65, 66, 67, 68, 70, 71],
  "recordedAt": "2026-12-25T20:55:00.000Z",
  "gapReport": { "readinessScorePercent": 100 }
}
```
