# Royal Gym — Full Project Audit Report

**Audit date:** 2026-12-09  
**Scope:** Entire workspace source, configuration, tests, native/build surfaces, dependencies, generated artifacts, and secret/configuration files.  
**No code was changed.**

## Scope Reassessment — Direct APK Delivery

This app is intended for direct delivery to a client, not Play Store/App Store release. Accordingly:

- The BG-001 Play Store signing concern is reduced, but a unique release signing key is still required for update identity and provenance.
- BG-012 is **Not applicable** for store-policy review, though privacy disclosure is still appropriate if PII and notifications are collected/displayed locally.
- Activation is materially more risky for direct APK distribution because any recipient can inspect/decompile the delivered APK, so client-side license checks should be treated as deterrence rather than strong security.
- Android backup, notification previews, restore validation, export handling, and the exposed Sentry token remain relevant regardless of distribution channel.

## 1. Executive Summary

**Overall health score: 6.2 / 10**

The project has substantial billing, migration, and UI regression coverage, and the core TypeScript, lint, and Vitest checks currently pass. The main risks are security/configuration defects rather than widespread test failures: the release build is signed with a debug key, the offline activation mechanism relies on a client-embedded secret, web bypasses activation, member/payment data is stored in unencrypted local storage, and Android backup can expose that local data.

## 2. Issue Count by Severity

| Severity | Count |
|---|---:|
| Critical | 0 |
| High | 6 |
| Medium | 7 |
| Low | 4 |
| Needs verification | 2 |
| **Total** | **18** |

## 3. Detailed Issue Table

| ID | Category | Severity | File:Line | Problem | Impact | Fix |
|---|---|---|---|---|---|---|
| BG-001 | Security / Build | **High** | `android/app/build.gradle:117` | The direct-distribution APK is configured with `signingConfigs.debug`, not a dedicated release keystore. | Every distributed build shares the debug signing identity, allowing weak update provenance and making it easier for an unauthorized APK to replace or masquerade as a future build. | Create and securely provision a private release keystore/signing config, never commit it or its password, and verify the APK certificate before every client delivery. |
| BG-002 | Security | **High** | `src/constants/activation.ts:5-29`, `src/utils/activation.ts:188-230` | Offline activation is protected by a XOR-obfuscated secret embedded in the client plus a locally verified SHA-256 master-key hash. | A device can be self-unlocked by extracting the secret or master key logic from the APK/JS bundle; local gym data is not protected by a server authority. | Use server-issued signed license tokens or an Ed25519/RSA-signed entitlement verified with a public key; keep private signing material outside the app. Use SecureStore for token storage and invalidate tokens when appropriate. |
| BG-003 | Security / Privacy | **High** | `src/app/index.tsx:51-53`, `src/context/GymContext.tsx:192` | Web builds bypass activation because `Platform.OS === 'web'` is considered activated. | The web build exposes all PII and payment data to any browser user who can access the deployed app. | Implement real authentication/authorization for web or explicitly disable web distribution. Never bypass the gate on web. |
| BG-004 | Data leak / Privacy | **High** | `src/context/GymContext.tsx:300-366`, `src/context/GymContext.tsx:1638-1660` | Gym members, phones, payments, receipts, and settings are persisted through AsyncStorage and exported as portable JSON. Data is not encrypted at rest. | Device theft, unlocked-device access, backups, malware, or backup transfer can expose full customer PII and financial records. | Encrypt sensitive database records at rest, keep export files encrypted, add explicit backup protection, and define retention/deletion behavior. |
| BG-005 | Privacy / Android | **High** | `android/app/src/main/AndroidManifest.xml:20` | Android manifest sets `android:allowBackup="true"`; generated secure-store backup rules do not necessarily exclude the app database and avatar files. | Android cloud/device backups can leak member records and photos across device restore scenarios. | Set `allowBackup="false"` or use strict `fullBackupContent`/`dataExtractionRules` exclusions for the database and avatars. Verify on Android 12+ restore. |
| BG-006 | Secrets | **Medium** | `.env.local:2`, `.gitignore:35-36` | A live-looking Sentry auth token is stored in the workspace local environment file. It is ignored by Git, but is present on the developer machine and could be shared in backups or support archives. | Unauthorized source-map upload access or organization abuse if this token is copied or committed accidentally. | Revoke/rotate the token immediately, use secret managers or CI secrets, and add secret scanning/pre-commit checks. |
| BG-007 | Privacy / Notifications | **Medium** | `src/services/notificationService.ts:124-148` | Fee notifications include member names and exact due amounts on the lock screen and notification history. | Nearby people or notification-log access can learn private member identities and payment status. | Use generic text such as “Membership fees are due” and require app authentication to view details. |
| BG-008 | Bugs / Restore | **Medium** | `src/context/GymContext.tsx:1663-1710`, `src/utils/migrations.ts:185-261` | Restore validation only checks for app tag and array types. Missing or malformed member fields are not normalized (`fullName`, `phone`, `status`, `plan`, `history`, numeric fields). | A manually edited or malformed backup can cause crashes in `.trim()`, `.replace()`, `.split()`, or UI calculations after restore. | Add strict schema validation and field normalization with per-field defaults; reject invalid backups atomically before mutating state. |
| BG-009 | UI / Data privacy | **Medium** | `src/app/(tabs)/settings.tsx:351-405`, `src/app/(tabs)/settings.tsx:485-530` | Full backups and CSV ledgers are written to shared cache and then exposed through OS share sheets; generated cache files are not deleted after sharing. | Sensitive PII remains in cache directories and may be picked up by other backup tools or apps with file access. | Use scoped Storage Access Framework, delete temporary files after share completion, and warn about sensitive export contents. |
| BG-010 | Build / Dependencies | **Medium** | `package.json:9-28`, `package-lock.json:5999`, `package-lock.json:7974`, `package-lock.json:13735` | Expo package versions do not match the installed Expo SDK; `npm audit --omit=dev` reports critical/high transitive vulnerabilities including `cross-spawn`, `ws`, and multiple glob/minimatch issues. | Build tooling and runtime can have command injection, memory exhaustion, or source-map leakage risk; mismatches can break native builds. | Run `npx expo install --fix`, update vulnerable transitive packages, regenerate lockfile, and rerun Expo Doctor plus an audit. |
| BG-011 | Accessibility | **Low** | `src/app/index.tsx:139-158`, `src/app/(tabs)/index.tsx:136-149`, `src/app/member/[id].tsx:584-591`, `src/components/*.tsx` | Numerous icon-only buttons do not provide `accessibilityLabel`, `accessibilityHint`, or `accessibilityRole`; several small targets lack adequate hit areas. | VoiceOver/TalkBack users cannot identify controls reliably, and users with motor impairments may miss small targets. | Add semantic labels, roles, hints, and 44×44 minimum hit areas/hitSlop across icon-only controls. |
| BG-012 | Privacy / Compliance | **Low** | `app.json:1-55`, entire app | No in-app privacy notice or data-handling explanation is present, and there are no store-distribution declarations because this is a direct APK build. | The gym owner and members may not understand what personal data is stored or exported, especially when notifications, camera, backups, and CSV/JSON exports are used. | Add a concise in-app privacy/data-handling notice, consent text, deletion instructions, and export warnings. Play/App Store privacy declarations are not required for this distribution model. |
| BG-013 | Bugs / Crash | **Medium** | `src/utils/format.ts:80-82` | `cleanPhoneNumber` assumes `phone` is a string and calls `.replace` directly. | Restored malformed records or legacy data can crash WhatsApp, SMS, call, or duplicate-phone flows. | Accept `unknown`/nullable phone input and return `''` unless the value is a string. Normalize member and payment phone fields during migration. |
| BG-014 | Bugs / Lifecycle | **Medium** | `src/context/GymContext.tsx:184-500` | Billing can run during initial hydration and AppState resume while state/ref synchronization effects and asynchronous writes are racing. | Rapid app resume/reload can theoretically duplicate accrual or persist stale state if state setters and refs are not synchronized before rechecking. | Serialize billing and persistence behind an explicit lifecycle lock, use state/ref single-source snapshots, and add deterministic AppState/reload regression tests. |
| BG-015 | Code quality / Testability | **Low** | `src/context/GymContext.tsx:184-1876`, `src/utils/billing.ts:260-430` | Core billing/context logic is highly monolithic and includes substantial duplicate state-update/persistence paths. | A future change can accidentally break refund, recurring billing, sequence, or restore behavior; diagnosis is slower. | Split context operations into domain services/hooks and keep billing, persistence, sequence, and migration independently testable. |
| BG-016 | Performance | **Low** | `src/context/GymContext.tsx:446-494`, `src/context/GymContext.tsx:500-530` | Recurring billing and notifications are re-evaluated on every significant state/settings change and AppState resume. | Large datasets can cause extra computation or notification rescheduling and battery/CPU churn. | Cache derived values, throttle notification sync further, and run billing only on explicit date/app-resume boundaries. |
| BG-017 | Build / Configuration | **Medium** | `package.json:9-28`, `app.json:38-43`, `metro.config.js:3-9` | Sentry is conditionally enabled by env variables, but no public DSN is present in the example/local configuration; release source-map support depends on a local auth token. | Production crashes may be unreported or source maps may fail to upload from CI. | Define environment profiles, validate DSN/config in release CI, and keep auth tokens exclusively in CI secrets. |
| BG-018 | **Needs verification** | **Needs verification** | `android/app/src/main/AndroidManifest.xml:1-25`, `android/app/build.gradle:93-123` | Generated native files may not reflect the final EAS build or are stale relative to `app.json`; native build artifacts and APKs exist in the workspace. | Stale native configuration could invalidate a manual audit or ship unrelated/generated debug artifacts. | Use one clean EAS build, scan the resulting manifest/APK, and verify Play/App Store signing with `apksigner`/Xcode tools. |

## 4. Top 10 Must-Fix-First

1. Replace release signing in `android/app/build.gradle:117` with a real release key.
2. Replace client-embedded activation verification with server-issued signed tokens or remove public web bypass.
3. Disable or tightly configure web activation and web distribution.
4. Encrypt sensitive local data or at minimum disable Android backup and protect exports.
5. Revoke/rotate the Sentry auth token and add secret scanning.
6. Fix strict restore schema validation to prevent malformed backup crashes.
7. Upgrade Expo dependencies and resolve `npm audit` vulnerabilities.
8. Remove PII from notification previews and require authentication for details.
9. Configure Android backup exclusions for database and avatar storage.
10. Add an in-app privacy/data-handling notice and accessible icon controls.

## 5. Quick Wins

- Set Android `allowBackup="false"` and/or add backup/data-extraction exclusions.
- Remove PII from notification body text.
- Revoke the local Sentry token and remove `.env.local` from any support archive.
- Make `cleanPhoneNumber` null-safe.
- Run `npx expo install --fix` and `npm audit fix` after reviewing breaking changes.
- Add `accessibilityRole="button"` and labels to icon-only controls.
- Delete temporary shared CSV/JSON cache files after share/export.
- Add a concise in-app privacy/data-handling notice for direct-client users.

## 6. Things You Could Not Verify

- Whether `.env.local` has already been committed to Git history or shared elsewhere.
- Whether EAS is using a remote app signing credential rather than the generated local `android/app/build.gradle` release config.
- Whether Android cloud backup rules from the installed Expo SecureStore plugin exclude AsyncStorage on the target OS.
- Real-device behavior on notched iOS/Android devices, foldables, tablets, and small screens under 360 px.
- Real Play/App Store policy acceptance and privacy labels.
- Production code signing and APK certificate identity.
- Whether the live Sentry auth token is still active or revoked.

## 7. Recommended Fix Order

1. **Contain security data exposure:** signing, activation, web bypass, backup rules, local encryption.
2. **Prevent crashes/data corruption:** restore schema validation and malformed-data normalization.
3. **Align dependencies/build:** Expo SDK mismatch, package vulnerabilities, EAS configuration, clean native build.
4. **Privacy/UI hardening:** notification text, export cache cleanup, privacy policy, accessibility.
5. **Performance/refactor:** lifecycle locking, notification throttling, context/billing modularization.
6. **Verification:** clean EAS builds, install test matrix, Vitest suite, Expo Doctor, npm audit, and APK signing/certificate verification for direct-client delivery.

## Validation Results

- `npm run typecheck`: passed
- `npm run lint`: passed
- `npm test -- --reporter=verbose`: passed
- `npx expo-doctor`: 1 failed check because 7 Expo packages are out of alignment
- `npm audit --omit=dev --json`: 7 production dependency findings (1 critical, 1 high, 5 moderate)
