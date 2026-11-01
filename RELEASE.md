# Royal Gym — Production Release Guide

This document provides complete instructions for building, deploying, securing, and maintaining **Royal Gym** across Native Android/iOS (via EAS) and Web (via Netlify).

---

## 1. Environment Configuration

### Required Variables
Every production build requires the following variables configured (refer to `.env.example` for details):

| Variable Name | Target | Purpose |
| :--- | :--- | :--- |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | Native & Web | Firebase Authentication & Firestore SDK key |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | Native & Web | Firebase Auth domain (e.g. `royal-gym-app.firebaseapp.com`) |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | Native & Web | Google Cloud / Firebase project ID |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | Native & Web | Firebase Storage bucket URI |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Native & Web | FCM sender ID |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | Native & Web | Firebase client app application ID |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Native & Web | Google OAuth 2.0 Web Client ID for native/web sign-in |
| `EXPO_PUBLIC_GYM_TENANT_ID` | Native & Web | Multi-tenant gym identifier (default: `royal-gym-main`) |
| `EXPO_PUBLIC_SENTRY_DSN` | Native & Web | Real-time crash and error reporting DSN |
| `EXPO_PUBLIC_ENABLE_WEB_PREVIEW` | Web | Set to `"false"` in production to enforce activation lock |
| `SENTRY_AUTH_TOKEN` | CI/Build | Sentry release upload token |

### Configuring EAS Environment Variables
```bash
# Push production environment secrets to EAS
npx eas-cli secret:create --name EXPO_PUBLIC_FIREBASE_API_KEY --value "..." --type string
npx eas-cli secret:create --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value "..." --type string
npx eas-cli secret:create --name EXPO_PUBLIC_GYM_TENANT_ID --value "royal-gym-main" --type string
```

### Configuring Netlify Environment Variables
Set in Netlify Site Settings $\rightarrow$ Environment Variables:
- `EXPO_PUBLIC_ENABLE_WEB_PREVIEW`: `false` (Production context)
- `EXPO_PUBLIC_GYM_TENANT_ID`: `royal-gym-main`

---

## 2. Firebase Security Rules & Indexes Deployment

Royal Gym utilizes multi-tenant Cloud Firestore security rules with default-deny permissions. All access is scoped under `/gyms/{tenantId}` and requires Google authentication.

### Deploy Command
```bash
# Deploy firestore rules and composite indexes
npx firebase deploy --only firestore:rules,firestore:indexes
```

### Deployed Artifacts:
- `firestore.rules`: Validates tenant scoping, schema fields, receipt sequences, and member records.
- `firestore.indexes.json`: Composite index for payments queries (`memberId ASC, createdAt DESC`).

---

## 3. Web Deployment (Netlify)

The web version is configured in `netlify.toml` with:
- Build command: `npm run build:web` (`npx expo export --platform web`)
- Publish directory: `dist`
- SPA Rewrite: `/*` $\rightarrow$ `/index.html` (HTTP 200)
- Immutable asset caching: `max-age=31536000, immutable` for `/assets/*`

To test the production web build locally:
```bash
npm run build:web
npx --yes serve -s dist -l 3000
```

---

## 4. Native App Builds (EAS)

Royal Gym uses Expo Continuous Native Generation (CNG). Never modify or create `ios/` or `android/` directories manually. Native behaviors are configured via `app.json` config plugins.

### Android Release (AAB / Play Store)
```bash
# Build production Android App Bundle (AAB)
npx eas-cli build --platform android --profile production
```

### Android APK (Direct Owner Installation)
```bash
# Build standalone APK for direct installation
npx eas-cli build --platform android --profile preview
```

### iOS Release (IPA / TestFlight)
```bash
# Build production iOS IPA
npx eas-cli build --platform ios --profile production
```

---

## 5. Offline Device Activation System

Royal Gym includes a cryptographic offline device activation lock:
1. Each device generates a deterministic 8-character hardware device code (e.g. `K7M4-9QX2`) derived from device identity and salt.
2. The gym owner generates a corresponding activation code (e.g. `XDYC6-2WBMR`) using `tools/activator.html`.
3. Upon entering the code, device status is marked active in SecureStore (`@royal_gym_device_activated_v2`).

### Rotating the Shared Activation Secret
If the activation secret needs rotation:
1. Generate a new high-entropy system key.
2. XOR-mask the key bytes and update `src/constants/activation.ts`.
3. Update `ACTIVATION_SECRET` in `tools/activator.html` to match.
4. **Note**: Existing activations will need regeneration if the salt is changed.

---

## 6. Pre-Release Verification Checklist

Before releasing any build or pushing to production, verify:

```bash
# 1. Typecheck: must exit 0 with 0 errors
npm run typecheck

# 2. Lint: must exit 0 with 0 errors and 0 warnings
npm run lint

# 3. Unit & Integration Tests: must pass all 40/40 tests
npm test
```

- [x] Zero hardcoded API keys or secrets in source code.
- [x] Firestore security rules deployed and active.
- [x] Single source of truth persistence (`DatabaseEnvelope` v3) active.
- [x] Notification time clamping verified (`0-23` hours, `0-59` minutes).
- [x] First-run setup modal active for fresh installations.
- [x] Light luxury boutique theme tokens strictly adhered to.
