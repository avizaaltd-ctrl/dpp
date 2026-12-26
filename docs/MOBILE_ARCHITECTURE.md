# Avizaa DPP — Modular Web & Flutter Mobile Architecture (QR + NFC)

Avizaa DPP is structured as a modular multi-platform repository targeting **Web**, **iOS & Android (Flutter)**, and **IONOS Shared Linux Server** — all talking to a single EU Battery Passport REST API enforcing Regulation (EU) 2023/1542 Article 77(2) 3-tier RBAC server-side.

## Architecture Overview

```mermaid
flowchart LR
  subgraph Web["Web App (frontend/)"]
    WUI["React UI + Live Webcam QR (jsQR) + Web NFC"]
    WCore["@avizaa/dpp-core (packages/dpp-core/)"]
    WUI --> WCore
  end

  subgraph Flutter["Flutter Mobile App (mobile/)"]
    FUI["Material 3 Screens (Passports / QR / NFC / Server)"]
    FQR["mobile_scanner (Live QR & GS1 DataMatrix)"]
    FNFC["nfc_manager v4 + nfc_manager_ndef (Read & Factory Write)"]
    FCore["lib/core/ (Gs1Parser, DppApiClient, SecureStorage)"]
    FUI --> FQR
    FUI --> FNFC
    FQR --> FCore
    FNFC --> FCore
    FUI --> FCore
  end

  subgraph Backend["IONOS Backend API (backend/)"]
    API["Express REST API + 3-Tier RBAC + GS1 Digital Link + AI Chat"]
  end

  WCore -->|"HTTPS JSON + Bearer JWT"| API
  FCore -->|"HTTPS JSON + Bearer JWT"| API
```

## Module Breakdown

| Directory | Responsibility |
| --- | --- |
| `backend/` | IONOS-compatible Express REST API, 72-point EU Battery Passport schema, strict 3-tier RBAC, GS1 resolver, QR SVG/PNG generator, BMS telemetry API, PDF/CSV gap exports, and external LLM Repair/Disposal Chat. |
| `packages/dpp-core/` | Platform-agnostic TypeScript SDK (`@avizaa/dpp-core`) providing GS1 Digital Link parsing, NFC RTD-URI NDEF encoding/decoding, typed models, and HTTP client for Web & JS integrations. |
| `frontend/` | React + Vite Web Portal & Public Passport UI consuming `@avizaa/dpp-core`, with **Live Camera QR Scanner** (`jsQR`), QR image upload, Android Web NFC, and Manufacturer Compliance Portal. |
| `mobile/` | Modular **Flutter** iOS & Android application (`avizaa_dpp_mobile`) with live camera QR/DataMatrix viewfinder (`mobile_scanner`), native CoreNFC/Android NFC tag reader & factory NTAG 213/215/216 writer (`nfc_manager` v4), Keychain/Keystore secure session storage, and embedded Repair/Disposal AI Chat. |

## Running the Flutter Mobile App Locally (iOS / Android)

### Prerequisites
- Flutter SDK (3.24+ / tested on Flutter 3.50.0, Dart 3.14.0)
- **iOS physical device** (CoreNFC requires real iPhone hardware + Apple Developer signing with the **Near Field Communication Tag Reading** capability enabled in Xcode)
- **Android physical device** (with Camera & NFC enabled)

### 1. Install Dependencies & Run Tests
```bash
cd mobile
flutter pub get
flutter analyze
flutter test
```

### 2. Run on iPhone or Android Connected to Your Mac Mini or IONOS Server
Point `AVIZAA_API_URL` at your IONOS HTTPS domain (or your Mac Mini's local Wi-Fi IP while running `./auto-sync-local.sh`):

```bash
cd mobile
# Against IONOS production server:
flutter run --dart-define=AVIZAA_API_URL=https://dpp.avizaa.com

# Or against your Mac Mini local backend on the same Wi-Fi:
flutter run --dart-define=AVIZAA_API_URL=http://192.168.1.50:3000
```
You can also change the API server URL live inside the app under the **Server** tab without rebuilding.

## Supported GS1 & NFC Formats (100% Parity Across Web & Flutter)
1. **Full GS1 Digital Link URL**: `https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142`
2. **Relative Path**: `/01/04012345678901/10/BATCH2027A/21/SN000142`
3. **Human-Readable GS1 Element String**: `(01)04012345678901(10)BATCH2027A(21)SN000142`
4. **Raw GS1 DataMatrix (FNC1 `\x1d`)**: `]d2010401234567890110BATCH2027A\x1d21SN000142`
5. **Physical NFC Tags (NTAG 213 / 215 / 216)**: Standard NFC Forum RTD-URI (`0x55`) NDEF records with prefix compression (`0x04` = `https://`).
