# Royal Gym — 100% Offline Local Release Guide

This document provides instructions for building, releasing, and maintaining **Royal Gym** as a **100% Pure Offline Local Mobile App**.

---

## 1. Architecture Overview

Royal Gym operates entirely **offline on device** with zero external server dependencies:
- **Local Persistence:** All members, payment transactions, plan configurations, dues, and receipt sequences are stored securely on-device via `AsyncStorage` using an atomic `DatabaseEnvelope` (Version 3).
- **Zero Server Setup:** No Firebase, no Cloud Firestore, no Google OAuth, and no web server dependencies.
- **Offline Backups:** 1-tap local JSON database export (shareable to WhatsApp, phone files, or Google Drive) and safe JSON restore with sequence collision prevention.
- **Ledger Export:** Excel/CSV payment transactions export.

---

## 2. Environment Configuration

Copy `.env.example` to `.env.local` for development:
```bash
cp .env.example .env.local
```

### Optional Telemetry (Sentry)
- `EXPO_PUBLIC_SENTRY_DSN`: Client-side error telemetry DSN (optional).
- `SENTRY_AUTH_TOKEN`: CI/Release build source-map upload token.

---

## 3. Local Verification Commands

Before creating any release build, verify that all checks pass:

```bash
# 1. Run unit test suite (39 tests)
npm test

# 2. Run linter
npm run lint

# 3. Run TypeScript typecheck
npx tsc --noEmit

# 4. Check project dependencies & config health
npx expo-doctor
```

---

## 4. Building the Android Release APK

### Local Android Build (Fastest)
Run inside the `./android` folder using the bundled Gradle wrapper:
```powershell
cd android
.\gradlew.bat assembleRelease
```
The output APK is generated at:
`android/app/build/outputs/apk/release/app-release.apk`

### EAS Cloud Build (Alternative)
```bash
npx eas-cli build --platform android --profile preview
```

---

## 5. Data Safety & Backup Integrity

- **Database Envelope:** Atomic, versioned storage envelope (`@royal_gym_database_v3`).
- **Sequences:** Auto-incrementing receipt numbers (`RG-1001...`) and member IDs (`M-101...`). On restore, sequences automatically advance beyond the highest imported numbers to guarantee zero collisions.
- **WhatsApp Integration:** Instant receipt sharing with customized gym branding and due reminders.
