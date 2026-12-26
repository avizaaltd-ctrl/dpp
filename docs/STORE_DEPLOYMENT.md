# Avizaa DPP — Google Play & Apple App Store Deployment Guide

Everything in the Flutter codebase (`mobile/`) is pre-configured for production store release:
- **Unified App ID / Bundle ID:** `com.avizaa.dpp`
- **Production Backend (automatic in Release builds):** `https://dpp.avizaa.com`
- **Privacy Policy & Support URL:** `https://dpp.avizaa.com/privacy`
- **Ready-to-upload Store Graphics (`mobile/store_assets/`):**
  - `play_store_icon_512.png` (512×512 PNG — Google Play Console)
  - `play_store_feature_graphic_1024x500.png` (1024×500 PNG — Google Play Console)
  - `app_store_icon_1024.png` (1024×1024 opaque RGB PNG — embedded in iOS `AppIcon.appiconset`)

---

## 0. First: Deploy the Live Privacy Policy URL

Both Google Play and Apple App Store check that your Privacy Policy URL returns HTTP 200. Push the latest web build to IONOS first:

```bash
git pull origin main && ./deploy-ionos-shared.sh --host u115191352@access993195437.webspace-data.io --domain https://dpp.avizaa.com
```

Verify **`https://dpp.avizaa.com/privacy`** loads cleanly in your browser.

---

## 1. Google Play Store Deployment (Android `.aab`)

### Prerequisites
1. Enroll a **Google Play Console** developer account ($25 one-time fee): `https://play.google.com/console` (choose **Organization** account for Avizaa LTD — note Google requires a D-U-N-S number for Organization accounts, which UK Ltd companies can look up free via Dun & Bradstreet UK).
2. On your Mac Mini (external disk project folder), generate your Play Store upload keystore **once**:
   ```bash
   ./build-store-releases.sh --init-keystore
   ```
   > **Back up `.tools/keystore/avizaa-upload-keystore.jks` and its password** into a secure password manager — never commit it to GitHub (already gitignored).

### Build the Signed Play Store Bundle (`.aab`)
```bash
./build-store-releases.sh --android
```
Output: `mobile/build/app/outputs/bundle/release/app-release.aab`

### Upload to Google Play Console
1. Click **Create app** → Name: `Avizaa DPP` · Default language: `English (United Kingdom)` · App type: `App` · Pricing: `Free`.
2. **Store Listing** → upload:
   - App icon: `mobile/store_assets/play_store_icon_512.png`
   - Feature graphic: `mobile/store_assets/play_store_feature_graphic_1024x500.png`
   - Phone screenshots: capture 4–6 clean screenshots on your Redmi phone (Home Directory, QR/NFC Scanner, Battery Passport Detail, BMS Health Gauges, Factory Ops).
3. **App Content** → complete:
   - **Privacy Policy URL:** `https://dpp.avizaa.com/privacy`
   - **Ads:** `No, my app does not contain ads`
   - **App Access:** Select *"All or some functionality is restricted"* and provide the demo credentials from Section 3 below so Google's reviewer can test Tier 2/3 & Factory Ops.
   - **Data Safety:**
     - Does your app collect or share any required user data? **Yes** (only for optional authorized sign-in accounts: Email address & User ID for App Functionality / Account Management, encrypted in transit over HTTPS, never shared with third parties).
     - Camera & NFC: processed ephemerally on-device; not collected or shared.
4. **Release → Testing (Internal Testing first, then Production)** → upload `app-release.aab`, enroll in **Play App Signing** (recommended default), and submit for review.

---

## 2. Apple App Store Deployment (iOS `.ipa`)

### Prerequisites
1. Enroll in the **Apple Developer Program** (£79/year): `https://developer.apple.com/programs/` (enroll as **Organization** for Avizaa LTD using your UK Ltd D-U-N-S number).
2. Install **Xcode** from the Mac App Store on your Mac Mini and sign in via **Xcode → Settings → Accounts** with your Apple Developer ID.
3. In **Apple Developer Portal → Certificates, Identifiers & Profiles → Identifiers**:
   - Register App ID: **`com.avizaa.dpp`**
   - Enable Capability: **NFC Tag Reading** (matches `mobile/ios/Runner/Runner.entitlements`).
4. In **App Store Connect** (`https://appstoreconnect.apple.com`):
   - Click **Apps → + New App** → Platform: `iOS` · Name: `Avizaa DPP` · Bundle ID: `com.avizaa.dpp` · SKU: `AVIZAA-DPP-IOS`.

### Build & Upload the iOS Archive (`.ipa`)
```bash
./build-store-releases.sh --ios
```
- The first time you run this, if Xcode needs your Team ID, the script automatically opens `mobile/ios/Runner.xcworkspace`.
- In Xcode: select **Runner** → **Signing & Capabilities** → check **Automatically manage signing** → select **Avizaa LTD** → click **Product → Archive** → **Distribute App → App Store Connect → Upload**.
- Once uploaded, the build appears in **App Store Connect → TestFlight** within ~10 minutes.

### App Store Connect Metadata Checklist
- **Privacy Policy URL:** `https://dpp.avizaa.com/privacy`
- **Support URL:** `https://dpp.avizaa.com/privacy`
- **Marketing URL:** `https://dpp.avizaa.com/pricing`
- **App Privacy (Nutrition Label):**
  - Data Linked to You (Account Sign-In only): **Contact Info → Email Address** (Purpose: App Functionality).
  - Tracking: **No** (no ATT prompt required).
- **Export Compliance:** Already configured automatically (`ITSAppUsesNonExemptEncryption = false` in `Info.plist`).
- **Screenshots:** Capture 6.7" iPhone screenshots directly from the Xcode iOS Simulator (`iPhone 16 Pro Max` — press `Cmd + S` in Simulator to save crisp PNGs).

---

## 3. Copy-Paste Store Listing & Reviewer Credentials

### App Name
`Avizaa DPP`

### Subtitle (iOS — max 30 chars)
`EU Battery Passport & NFC`

### Short Description (Google Play — max 80 chars)
`Scan QR & NFC EU Battery Passports, inspect BMS health, and program NTAG labels.`

### Full Description (Both Stores)
```text
Avizaa DPP is the official EU Digital Battery Passport app by Avizaa LTD, built for Regulation (EU) 2023/1542 across EV, e-bike / LMT, and industrial (> 2 kWh) batteries.

INSTANT QR & NFC PASSPORT LOOKUP
• Scan GS1 Digital Link QR codes, DataMatrix labels, or NFC NTAG tags to open verified battery passports immediately.
• View public safety guidance, fire extinguishing agents, hazardous substance notices, capacity, chemistry, and recycling instructions without signing in.
• Save public passports locally for offline field inspection.

AUTHORIZED TECHNICIAN & INSPECTOR ACCESS
• Sign in with accredited repairer, recycler, or authority credentials to unlock EU Article 77(2) restricted tiers.
• Inspect live Battery Management System (BMS) State of Health gauges, cycle counts, remaining capacity, and dismantling guides.
• Ask the built-in Battery Assistant safety, repair, or disposal questions grounded in verified passport records.

FACTORY & MANUFACTURER FIELD TOOLS
• Push live BMS telemetry updates straight from the field.
• Write and verify GS1 Digital Link URLs onto factory NTAG 213/215/216 NFC stickers.
• Generate and share Compliance Readiness Reports (PDF & CSV) for the 18 February 2027 EU deadline.
```

### iOS Keywords (max 100 chars)
`battery passport,EU 2023/1542,GS1,QR scanner,NFC,BMS,EV battery,e-bike,compliance,Avizaa`

### App Review Notes & Demo Credentials (Paste into both Play Console & App Store Connect)
```text
Public passport lookup requires no login — tap any battery card on the Home tab or enter GTIN 04012345678901, Batch BATCH2027A, Serial SN000142.

To review authorized Technician / Manufacturer features (BMS health gauges, live telemetry push, NFC sticker writer, and PDF/CSV compliance reports), sign in via the Account/Server tab using:
- Email: admin@avizaa.com
- Password: AvizaaAdmin!2027

Camera is used solely to scan GS1 QR/DataMatrix battery labels; NFC is used solely to read/write GS1 NTAG battery stickers. No real hardware tag is required to review the app — all passport, BMS, and report features can be tested via the published directory and sample data buttons.
```

---

## 4. Releasing Future Updates

Every time you publish a new version to Google Play or TestFlight:
```bash
./build-store-releases.sh --bump-build   # increments 1.0.0+1 -> 1.0.0+2
./build-store-releases.sh --android
./build-store-releases.sh --ios
```
