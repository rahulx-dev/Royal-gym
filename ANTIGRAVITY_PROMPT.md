# ANTIGRAVITY PROMPT — ROYAL GYM PRE-RELEASE HARDENING

## Role
You are an expert senior React Native / Expo engineer working on a production-bound mobile app. Work methodically, verify everything, and never fabricate results.

## Project Context
- **App:** Royal Gym — single-owner gym management app (members, payments, plans, passcode lock, cloud sync).
- **Tech:** Expo SDK 58, expo-router (routes in `src/app/`), TypeScript, Firestore backend, Sentry, Netlify web deploy (`netlify.toml`).
- **Root:** `C:\Users\LUCKY\OneDrive\Desktop\Royal Gym`
- The app ships with **zero default member/payment data** — do not add seed data.
- Rules: **Do not create or edit `ios/` / `android/` directories by hand** (Continuous Native Generation). Use `npx expo install` for dependencies. Prefer small, focused changes that match existing code style.

## Hard Constraints
- Never add, rotate, or expose real secrets in plaintext source.
- Do not change observable app behavior beyond what each task specifies.
- After each task run `npm run typecheck`, `npm run lint`, `npm test` (must stay at 40/40 passing).
- Read files first; do not trust assumptions. Keep commits small and message-driven.

---

## TASK A — SECURITY (CRITICAL, first)

### A1. Regenerate device-activation secret
- File: `src/constants/activation.ts` (uses `_KEY_BYTES` / `_KEY_MASK` XOR obfuscation).
- The shared secret is hardcoded & derivable from the binary/web bundle. Generate a new random private secret, reconstruct with the same XOR-mask technique, update BOTH `src/constants/activation.ts` AND `tools/activator.html` so codes match.
- Compatibility note: existing activation codes become invalid — document how the owner regenerates their device code.

### A2. Enforce web-preview bypass config
- Web build bypasses activation by default (env `EXPO_PUBLIC_ENABLE_WEB_PREVIEW` defaults enabled).
- Set production Netlify env `EXPO_PUBLIC_ENABLE_WEB_PREVIEW=false`. Confirm the built web bundle does not contain a plaintext activation-secret string.

### A3. Firestore security rules
- Deliver working `firestore.rules` for `gyms/{tenantId}` tree: **authenticated-only** reads/writes for the owner, members/payments subcollections scoped to the tenant, no public reads.
- Add `firestore.indexes.json` for any composite queries (e.g., payments by memberId + date).
- Document the deploy step (`firebase deploy --only firestore:rules`).

### A4. Production env documentation
- Create `.env.example` (no real secrets) listing every required `EXPO_PUBLIC_*` var (Firebase, Google client ID, Sentry DSN, GYM_TENANT_ID), noting EAS + Netlify setup.

---

## TASK B — BUGS / ORPHANED FEATURES

### B1. Orphaned notification pipeline
- `src/context/GymContext.tsx` (~line 587) calls `syncDueNotifications()` on mount and requests permission; the Settings toggle was removed → users have no control.
- **Pick one:** (a) remove the effect + `notificationReminders`/`dailySummaryTime` settings, OR (b) re-add a proper Settings toggle + time editor.
- If keeping notifications: clamp `parseSummaryTime` hour to 0–23, minute to 0–59.

### B2. Swallowed errors in secure storage
- `src/utils/secureStorage.ts` (two `// Ignore error` blocks). Add `console.warn` at minimum; surface a user alert on passcode/activation save failure.

### B3. Tighten `any` typing
- Replace `any` in: `src/components/GoogleAuthModal.tsx` (catch), `src/services/nativeGoogleAuth.ts` (catch), `src/app/(tabs)/settings.tsx` (`handleUpdatePlanField` value), `src/components/animated/ScalePressable.tsx` (press handlers). Use `unknown` + narrowing or proper gesture/pressable types.

### B4. Delete empty folder
- Remove the empty `src/theme/` directory (leftover from dark-theme removal).

---

## TASK C — CODE QUALITY / MAINTAINABILITY

### C1. Split oversized files
- `settings.tsx` (~60KB), `payments.tsx` (~40KB), `AddMemberModal.tsx` (~43KB), `RecordPaymentModal.tsx` (~35KB), `MemberDetailModal.tsx` (~31KB).
- Extract `StyleSheet`s into co-located style modules; extract reusable sub-blocks (Plans Editor, Passcode, Backup sections) into components. Behavior must not change.

### C2. Centralize colors
- Create `src/constants/colors.ts` with named constants; replace hardcoded hex everywhere (`#007AFF`, `#E11D48`, `#8E8E93`, etc.).

### C3. Consolidate persistence
- `GymContext` writes a full `DatabaseEnvelope` AND five separate keys on every state change. Choose one source of truth (recommend the envelope), remove redundant writes, keep a migration path for existing stored data.

---

## TASK D — RELEASE / POLISH

### D1. First-run onboarding
- App starts with placeholder settings ("Royal Gym", "Chandankiyari", phone `9826012345`, ₹500/mo). Add a lightweight first-run prompt to confirm/edit gym name, phone, address, default fees.

### D2. App metadata
- Confirm `app.json` version, iOS `supportsTablet` (true/false per testing), final splash/icon assets.

### D3. Release documentation
- Write `RELEASE.md`: env vars, Firebase rules deploy, Netlify config, EAS build, activation-secret rotation, testing checklist.

---

## VERIFICATION / DONE CRITERIA
For every task, confirm:
1. `npm run typecheck` → exit 0.
2. `npm run lint` → exit 0, no warnings.
3. `npm test` → all 40 tests pass.
4. No secrets in committed files; clear commit messages.
5. For A1–A3: verify a fresh install cannot bypass activation (clean device + web build with flag disabled).

## Order
A1 → A2 → A3 → A4 → B1 → B2 → B3 → B4 → C1 → C2 → C3 → D1 → D2 → D3 → verification.
