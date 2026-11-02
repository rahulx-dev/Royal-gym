# ROYAL GYM — DEEP DEBUG REPORT (Dead Code / Crashes / Bugs)

Date of scan: (generated this session)
State: working tree clean on `main`; typecheck, lint, and tests green.

---

## Verification results
- `npm run typecheck` → exit 0
- `npm run lint` → exit 0, 0 warnings
- `npm test` → 39/39 passing (5 test files: syncAndBackupIntegrity, sequence, stats, billing, notification)
- `git status` → clean tree (all committed)

---

## DEAD CODE / LEFTOVER FILES (after server + login + PIN removal)

| # | File | Status | Action |
|---|---|---|---|
| 1 | `tools/activator.html` | Orphaned — activation feature fully removed; 0 references in `src/` | Delete |
| 2 | `firebase.json` | Orphaned Firebase deploy config | Delete |
| 3 | `firestore.rules` | Orphaned Firestore rules (no server) | Delete |
| 4 | `firestore.indexes.json` | Orphaned Firestore indexes | Delete |
| 5 | `netlify.toml` | Orphaned web-deploy config | Delete |
| 6 | `android/app/google-services.json` | Orphaned Firebase native config | Delete |
| 7 | `.env.example` | Still documents `EXPO_PUBLIC_FIREBASE_*` + Google client ID (unused) | Clean references |
| 8 | `.env.local` | Still holds Firebase + Google secret values | Remove leftover secrets |
| 9 | `RELEASE.md` | Still references Firebase deploy steps / env vars | Clean references |

Note: Sentry is still actively used in `src/app/_layout.tsx` — keep it.

---

## CRASH POTENTIAL (reviewed — all guarded, no confirmed crash)
- Date parsing (`parseFlexibleDate` / `parsePaymentDate`): `isNaN` checks + confidence flags.
- Billing/due math: `Math.max(0, …)` and division guarded by `> 0`.
- `parseSummaryTime` (notifications): hour/minute clamped 0–23 / 0–59.
- `restoreBackup`: validates array structure before use.
- `RecordPaymentModal` amount: rejects NaN / ≤0.
- `MemberDetailModal`: `if (!member) return null` guards.
- Month navigation in `payments.tsx`: `setDate(1)` prevents 31-day skip bug.

## Minor / low-risk
- `src/app/(tabs)/settings.tsx:81` `word[0]` initials — yields `undefined` on empty part but `.join()`/`.toUpperCase()` handle gracefully (no crash).
- `dist/` web-build output exists on disk but is gitignored (harmless).

---

## Conclusion
No runtime bugs, no crashes, no broken logic. The only outstanding items are leftover/orphaned files from the server/login removal (items 1–9 above).
