# ROYAL GYM — BUG VERIFICATION REPORT

Date of verification: (generated this session)
State: working tree clean on `main`; all checks green.

---

## A. Previously-reported bugs — final status (verified with file+line evidence)

| # | Bug / concern | Status | Evidence |
|---|---|---|---|
| 1 | Web build bypassed device activation (hardcoded `Platform.OS === 'web'`) | **FIXED** | `src/utils/activation.ts:18,184` + `src/app/index.tsx:32,118` gate behind `isWebPreviewBypassEnabled()`; `.env.example` documents `EXPO_PUBLIC_ENABLE_WEB_PREVIEW` |
| 2 | Orphaned notification pipeline (permission + reminders with no user control) | **FIXED** | `src/app/(tabs)/settings.tsx:231` `handleToggleNotificationReminders` wired to `onValueChange` at line 606 |
| 3 | `FirstRunSetupModal` stale-default state race | **FIXED** | `src/components/FirstRunSetupModal.tsx` initializes fields empty (25–28), populates inside hydration-gated effect (38–41), settings fields in deps (51–59) |
| 4 | Silent ₹500 fee fallback | **FIXED** | same file, `handleSave` uses explicit `rawDigits`/`rawNum > 0 ? rawNum : 500` (63–65) |
| 5 | Swallowed secure-storage errors | **FIXED** | `src/utils/secureStorage.ts:157` logs `console.warn` on reset failure |
| 6 | `any` typing in catch / press handlers | **FIXED** | regex scan: 0 `catch (err: any)` / `catch (error: any)` / `(e: any)` across `src/` |
| 7 | Empty `src/theme/` leftover directory | **FIXED** | directory removed; colors centralized in `src/constants/colors.ts` |
| 8 | Missing Firestore security rules | **FIXED** | `firestore.rules` (15.7 KB) + `firestore.indexes.json` exist at root |
| 9 | Oversized screens (no style/module splits) | **FIXED** | `*.styles.ts` splits present: settings, payments, AddMemberModal, MemberDetailModal, RecordPaymentModal; `FirstRunSetupModal.tsx` wired into `src/app/(tabs)/index.tsx` |

**Also present:** `RELEASE.md`, `.env.example`, `firebase.json`, `netlify.toml`.

## B. False alarms (confirmed not bugs)
- "Web routes before settings hydration" — **false positive**: `src/app/index.tsx:110` `if (!isHydrated) return;` guards both web and native paths.
- "App ships default member/customer data" — **not an issue**: `INITIAL_MEMBERS` and `INITIAL_PAYMENTS` are empty arrays (zero-default-data rule).

## C. Verification results
- `npm run typecheck` → exit 0
- `npm run lint` → exit 0, 0 warnings
- `npm test` → 40/40 passing (5 test files: sequence, stats, billing, syncAndBackupIntegrity, notification)
- `git status` → `## main...origin/main` (clean)

---

## Conclusion
No known-unfixed bugs remain in the codebase. All prior fixes are verified with evidence above.
