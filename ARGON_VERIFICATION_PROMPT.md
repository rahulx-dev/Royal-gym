# ROYAL GYM — AUDIT VERIFICATION & CODEBASE REVIEW PROMPT FOR ARGON

Hello Argon,

We have resolved all 12 issues previously identified in the Royal Gym codebase (an offline-first, local-only React Native + Expo application).

We would like you to perform a two-part review:
1. **Verification of the 12 Fixes**: Confirm whether each of the 12 bug fixes listed below is 100% complete, correct, and free of unintended side effects.
2. **Deep Hunt for Any New Bugs or Regressions**: Scrutinize the updated codebase for any newly introduced bugs, financial inaccuracies, edge-case crashes, memory leaks, or offline persistence risks.

---

## PART 1: VERIFY THE 12 PREVIOUS BUG FIXES

### Bug 1: `addMember` Date Format Corruption
- **Previous Issue**: Slicing human-readable date strings (e.g. `"02 Nov 2026".slice(0, 7)`) corrupted `billingStartDate` and created invalid `lastBilledPeriod: "02 Nov "`.
- **Files Changed**: `src/context/GymContext.tsx` & `src/components/AddMemberModal.tsx`
- **Fix Applied**: 
  - `addMember` now parses `joiningDate` through `parseFlexibleDate` to guarantee a canonical ISO `YYYY-MM-DD` string.
  - `lastBilledPeriod` is set to `effectiveJoinDate.slice(0, 7)` which produces valid `"YYYY-MM"`.
- **Argon Checklist**:
  - [ ] Verify `addMember` with slash dates ("DD/MM/YYYY"), ISO dates ("YYYY-MM-DD"), and empty values.
  - [ ] Confirm `billingStartDate` and `lastBilledPeriod` never contain human-readable month names or corrupted substrings.

---

### Bug 2: `lastBilledPeriod` Format Mismatch
- **Previous Issue**: `GymContext.tsx` wrote `"YYYY-MM"`, while `billing.ts` checked `"MMMM YYYY"` (e.g., `"November 2026"`), causing `processRecurringBilling` to repeatedly re-bill members in the same month.
- **Files Changed**: `src/context/GymContext.tsx` & `src/utils/billing.ts`
- **Fix Applied**: 
  - Canonical format is strictly standardized to `"YYYY-MM"`.
  - `computeMemberDueStatus` and `processRecurringBilling` check both canonical `"YYYY-MM"` and legacy `"MMMM YYYY"` for backwards compatibility with existing stored member data.
- **Argon Checklist**:
  - [ ] Verify `processRecurringBilling` correctly skips members already billed in the current period.
  - [ ] Verify that backwards compatibility with legacy `"Month YYYY"` data works seamlessly.

---

### Bug 3: Double-Advancing `nextDueDate` on Pending / Accrued Dues
- **Previous Issue**: Settling an accrued due (`dueAmount > 0`) or "Pay Later" balance unconditionally advanced `nextDueDate` a second time, giving members free unbilled months. Also, anchor days (e.g. Jan 31 -> Feb 28 -> Mar 31) were lost.
- **Files Changed**: `src/context/GymContext.tsx` (`markMemberPaid`, `recordCustomPayment`) & `src/utils/migrations.ts`
- **Fix Applied**: 
  - When settling an existing `dueAmount > 0` where `nextDueDate > todayIso`, the payment clears the due without advancing `nextDueDate` again.
  - When `nextDueDate <= todayIso`, `calculateNextDueDate` is called with the member's `preferredDay` anchor, and clamped with `createClampedDate` to prevent month-skipping (e.g., Feb 31 -> Feb 28).
- **Argon Checklist**:
  - [ ] Verify member with `dueAmount > 0` paying off dues does not jump `nextDueDate` twice.
  - [ ] Verify month clamping and anchor day preservation across 28/30/31-day transitions.

---

### Bug 4: Double-Deduction & Infinite Retention of `advanceCredit`
- **Previous Issue**: `computeMemberDueStatus` already subtracted `advanceCredit` from dues. `markMemberPaid` subtracted it a second time. In `recordCustomPayment`, applied `advanceCredit` was never deducted from the member's profile, granting perpetual discounts.
- **Files Changed**: `src/context/GymContext.tsx` & `src/utils/billing.ts`
- **Fix Applied**: 
  - `markMemberPaid` and `recordCustomPayment` deduct `advanceCredit` exactly once.
  - In `recordCustomPayment`, any existing advance credit consumed to offset dues is deducted from the profile, and only actual excess payment amounts are credited.
- **Argon Checklist**:
  - [ ] Verify member with ₹200 advance credit paying ₹500 fee is correctly charged ₹300, and their advance credit is updated to ₹0 (not retained forever).
  - [ ] Verify overpayment (e.g. paying ₹700 on a ₹500 fee) correctly sets advance credit to ₹200.

---

### Bug 5: `waiveMemberFee` Reverting on Next Render
- **Previous Issue**: Tapping "Waive Month Fee (Absent)" cleared dues for the instant, but the next render ran `computeMemberDueStatus` which saw `dueAmount === 0` on an overdue date and re-accrued the fee.
- **Files Changed**: `src/context/GymContext.tsx` & `src/utils/billing.ts`
- **Fix Applied**: 
  - `waiveMemberFee` records the waived period into `member.waivedPeriods: string[]`.
  - Both `computeMemberDueStatus` and `processRecurringBilling` inspect `member.waivedPeriods`. If the current cycle is waived, no dues are accrued and status remains 'PAID'.
- **Argon Checklist**:
  - [ ] Verify waiving a fee permanently persists across app re-renders, restarts, and recurring billing runs.
  - [ ] Verify that next month's billing activates normally after a waived month.

---

### Bug 6: Hard Member Deletion Breaking Financial History & Invoices
- **Previous Issue**: Deleting a member removed the object completely from the `members` array. Historical payment records referencing `payment.memberId` became broken orphans, corrupting ledger totals and revenue reports.
- **Files Changed**: `src/context/GymContext.tsx` (`deleteMember`)
- **Fix Applied**: 
  - `deleteMember` soft-deletes the member by setting `isArchived: true` and `archivedAt: new Date().toISOString()`.
  - Active member screens filter by `!m.isArchived`, while payment ledgers and audit records preserve full member metadata.
- **Argon Checklist**:
  - [ ] Verify that deleting a member removes them from member lists but preserves past payment records with correct member names.

---

### Bug 7: Backup Export Containing Device-Local Avatar Paths
- **Previous Issue**: Backup JSON saved raw local file URIs (e.g., `file:///data/user/0/.../avatar_123.jpg`), which are invalid when restored on another device or after app reinstall.
- **Files Changed**: `src/context/GymContext.tsx` (`exportBackup`)
- **Fix Applied**: 
  - `exportBackup` converts local avatar files into portable Base64 data URIs (`data:image/jpeg;base64,...`) before exporting the JSON file.
- **Argon Checklist**:
  - [ ] Verify exported backup JSON contains self-contained Base64 avatars.
  - [ ] Verify restoring on a clean install properly reconstructs avatar images locally.

---

### Bug 8: Static Date Grouping in Payments Screen
- **Previous Issue**: Payments screen grouped items into `TODAY`, `YESTERDAY`, and `EARLIER` based on static timestamps calculated once at component mount. If the app stayed open past midnight, date groups were stale.
- **Files Changed**: `src/app/(tabs)/payments.tsx`
- **Fix Applied**: 
  - Implemented dynamic date bucket resolver (`resolveDynamicDateBucket`) that evaluates payment timestamps dynamically against the current local date.
- **Argon Checklist**:
  - [ ] Verify date grouping dynamically and accurately assigns payments to TODAY, YESTERDAY, or EARLIER.

---

### Bug 9: Hermes Android ICU Crash Risk with `toLocaleString`
- **Previous Issue**: Using `date.toLocaleString('en-US', { month: 'long', year: 'numeric' })` causes fatal crashes or silent failures on Android Hermes engines that lack full ICU data.
- **Files Changed**: `src/app/(tabs)/index.tsx`, `src/components/DatePickerSheet.tsx`, `src/utils/billing.ts`
- **Fix Applied**: 
  - Replaced all non-ICU date formatting with pure JS lookup tables: `formatMonthYearPeriod` and `LONG_WEEKDAYS` constants.
- **Argon Checklist**:
  - [ ] Search the entire `src/` codebase for any remaining unsafe `toLocaleString` or `toLocaleDateString` calls.

---

### Bug 10: Splash Screen White Flash / Premature Dismissal
- **Previous Issue**: Native splash screen was dismissed before state hydration completed, showing an unstyled white flash or blank screen on cold start.
- **Files Changed**: `src/app/_layout.tsx`
- **Fix Applied**: 
  - Created `SplashHydrationGate` component that holds the splash screen visible with `SplashScreen.preventAutoHideAsync()` until `isHydrated` is true and fonts are fully loaded, then smoothly hides the splash.
- **Argon Checklist**:
  - [ ] Verify app launch flow and ensure no blank/white flash occurs before the UI is ready.

---

### Bug 11: `RecordPaymentModal` Missing Avatar Visuals & Selection Init
- **Previous Issue**: The payment modal showed text-only initials instead of avatar pictures, and re-opening the modal for a different member could retain stale selection state.
- **Files Changed**: `src/components/RecordPaymentModal.tsx`
- **Fix Applied**: 
  - Added member avatar image rendering in member selector chips and dropdown lists.
  - Added `useEffect` triggered on `visible` prop to re-initialize member selection cleanly.
- **Argon Checklist**:
  - [ ] Verify avatar images render properly in `RecordPaymentModal`.
  - [ ] Verify opening the modal for Member B after Member A cleanly selects Member B.

---

### Bug 12: `FirstRunSetupModal` Phone Validation & Post-Restore Dismissal
- **Previous Issue**: Setup modal accepted invalid phone numbers, and restoring a backup from the modal did not dismiss the modal even though valid gym data was loaded.
- **Files Changed**: `src/components/FirstRunSetupModal.tsx`
- **Fix Applied**: 
  - Enforced strict 10-digit Indian phone regex (`/^[6-9]\d{9}$/`).
  - Added state watcher that automatically dismisses `FirstRunSetupModal` if a valid gym profile is hydrated or restored.
- **Argon Checklist**:
  - [ ] Verify phone validation rejects strings like `12345` or letters.
  - [ ] Verify restoring backup inside the setup flow successfully closes the modal.

---

## PART 2: COMPREHENSIVE NEW BUG & REGRESSION HUNT

Please conduct a rigorous, line-by-line review across the codebase and report:

1. **Financial & Math Edge Cases**:
   - Are there any scenarios where `dueAmount` becomes negative or `NaN`?
   - What happens when a member pays multiple months in advance? Does `nextDueDate` advance proportionally?
   - What happens if a member on a quarterly/annual plan changes plans mid-cycle?
   - Are partial payments handled correctly without losing the remaining balance?

2. **Offline Storage & Atomicity**:
   - Inspect `enqueueEnvelopeWrite` in `GymContext.tsx`. Is it completely atomic and race-condition free under rapid concurrent updates?
   - What happens if the app crashes mid-write? Does `AsyncStorage` corruption recovery work cleanly?

3. **Date Math & Calendar Boundaries**:
   - Check leap years (Feb 29) and 31-day to 30-day transitions (e.g., Aug 31 -> Sep 30 -> Oct 31).
   - Are timezone conversions consistent across local time and UTC? (Royal Gym operates on IST/Local time).

4. **Performance & Memory Leaks**:
   - Are there any un-cancelled `setTimeout` / `setInterval` timers or event listeners in any components?
   - How does `computedMembers` perform with 1,000+ members? Are there unnecessary re-computations or memory spikes?

5. **Crash Potential**:
   - Any unprotected `JSON.parse`?
   - Any property accesses on potentially null/undefined objects (`?.` missing)?

---

### Expected Output Format from Argon:
1. **Verification Matrix**: Table of the 12 bugs with Status (VERIFIED FIXED / NOT FIXED / PARTIALLY FIXED) and evidence.
2. **New Bugs Found**: Detailed list of any newly discovered bugs, ranked by severity (CRITICAL, HIGH, MEDIUM, LOW), explaining:
   - File and line number
   - Scenario to reproduce
   - Root cause
   - Recommended fix
3. **Overall Assessment**: Go / No-Go verdict for production release.
