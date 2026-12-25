# Modular Web & Mobile Architecture (QR + NFC Scanners) — Avizaa DPP

Avizaa DPP is structured as a modular multi-platform codebase so **Web (`frontend/`)**, **Native Mobile (`mobile/` — iOS & Android)**, and **Backend (`backend/`)** share a single EU Battery Passport core with zero duplicated compliance or GS1 parsing logic.

---

## 1. Module Architecture

```mermaid
flowchart TB
    Core["packages/dpp-core (@avizaa/dpp-core)\nPure TypeScript · Zero DOM / Zero Node Deps\n- 72-Point Types & RBAC Contracts\n- GS1 Digital Link + QR + NFC NDEF URI Parser/Encoder\n- Cross-Platform AvizaaDppClient\n- QrScannerAdapter / NfcScannerAdapter / TokenStorageAdapter"]

    Web["frontend/ (Vite + React Web App)\n- Same-Origin Web Adapter\n- Web NFC Adapter (Android Chrome)\n- Public Passport, Portal & AI Chat"]

    Mobile["mobile/ (React Native / Expo iOS & Android)\n- SecureStore Auth Adapter\n- Native NFC Reader/Writer (react-native-nfc-manager)\n- Native QR / DataMatrix Camera (expo-camera)"]

    Backend["backend/ (IONOS Node.js REST API)\n- GS1 Resolver (/01/:gtin/10/:batch/21/:serial)\n- Strict 3-Tier RBAC + Multi-Tenant Isolation\n- External LLM PDF Extractor & BMS Telemetry API"]

    Core --> Web
    Core --> Mobile
    Web -->|HTTPS JSON| Backend
    Mobile -->|HTTPS JSON| Backend
```

---

## 2. Shared `@avizaa/dpp-core` Capabilities (`packages/dpp-core/`)

| Module | Purpose |
| :--- | :--- |
| `src/types.ts` | Canonical TypeScript interfaces for all 71+1 EU Battery Passport payloads, Compliance Gap Reports, BMS Telemetry, and 3-tier RBAC auth sessions. |
| `src/gs1.ts` | `parseGs1DigitalLink()` parses full HTTPS URLs, relative `/01/...` paths, parenthesized GS1 strings `(01)...(10)...(21)...`, and raw FNC1 `\x1d` DataMatrix barcodes. `parseNdefUriRecord()` and `buildNdefUriPayload()` decode/encode standard NFC Forum RTD-URI records (NTAG 213/215/216). |
| `src/apiClient.ts` | `AvizaaDppClient` works identically in Web (`baseUrl: ''`) and Native Mobile (`baseUrl: 'https://dpp.avizaa.com'`), including 1-call `resolveScannedPayload(rawQrOrNfc)`. |
| `src/scanner.ts` | Clean `QrScannerAdapter`, `NfcScannerAdapter`, and `TokenStorageAdapter` contracts so camera and NFC hardware implementations stay cleanly isolated per platform. |

---

## 3. Bootstrapping the Native iOS & Android Mobile App (`mobile/`)

The `mobile/` folder already contains pre-wired adapters:
- `mobile/src/services/dppMobileClient.ts` — plugs `expo-secure-store` into `AvizaaDppClient`.
- `mobile/src/scanners/nativeNfcAdapter.ts` — wraps `react-native-nfc-manager` for **reading** NFC tags in the field and **writing** GS1 Digital Link NDEF URI tags on the manufacturing line.
- `mobile/src/scanners/nativeQrAdapter.ts` — wraps `expo-camera` / VisionCamera QR scans into `ScanResult`.

### Quick Native Setup (Expo Development Build)
> Note: Physical NFC hardware requires an Expo Dev Build (`npx expo prebuild` + Xcode on macOS for iOS CoreNFC or Android Studio for Android NFC), as Expo Go does not include custom NFC entitlements.

1. Initialize Expo inside `mobile/` and install native scanner modules:
   ```bash
   cd mobile
   npx expo install expo-camera expo-secure-store react-native-nfc-manager
   ```
2. Configure `app.json` permissions:
   - **iOS**: `NSCameraUsageDescription`, `NFCReaderUsageDescription`, and `com.apple.developer.nfc.readersession.formats: ["NDEF"]`.
   - **Android**: `android.permission.CAMERA` and `android.permission.NFC`.
3. Point `createMobileDppService({ apiBaseUrl: 'https://<your-ionos-domain>', storage: secureStoreAdapter })` at your IONOS deployment.
4. Scan any QR code or tap an NTAG215 battery sticker → `client.resolveScannedPayload(scan.rawPayload)` resolves the exact EU Battery Passport filtered strictly by the mobile user's logged-in `access_tier` (`PUBLIC`, `LEGITIMATE_INTEREST`, or `AUTHORITIES`).
