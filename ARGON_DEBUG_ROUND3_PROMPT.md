# ROYAL GYM — AUDIT ROUND 3: FINAL VERIFICATION & DEEP DEBUG PROMPT FOR ARGON

Hello Argon,

Following your Part 2 report, we have applied all 4 patches to the codebase (`src/context/GymContext.tsx`, `src/utils/billing.ts`, and `__tests__/billing.test.ts`).

We are packaging the entire current codebase for you in this Round 3 audit. Please execute two critical tasks:

---

## TASK 1: VERIFY THE 4 RECENT PATCHES (PART 2 FIXES)

Please review the code and confirm whether each of the 4 recent patches is completely resolved:

### 1. Advance Payment Double-Crediting Fix
- **Location**: `src/context/GymContext.tsx` (lines 610–635 in `recordCustomPayment`)
- **Fix Logic**:
  - `nextDueDate` is only advanced when `computed.dueAmount > 0 && calc.remainingDue === 0 && !wasAlreadyAdvancedForAccruedDue`.
  - When `computed.dueAmount === 0`, `nextDueDate` is preserved, and the payment is strictly credited to `advanceCredit`.
  - On `nextDueDate`, `processRecurringBilling` automatically consumes `advanceCredit` to settle the cycle.
  - Also verified `lastBilledPeriod` is only updated when an active due is cleared.
- **Verification Request**: Confirm whether a member paying in advance when dues are 0 gets strictly 1 billing cycle per payment amount, without jumping `nextDueDate` prematurely.

### 2. Legacy Payment Date Precedence Fix
- **Location**: `src/utils/billing.ts` (lines 191–215 in `parsePaymentDate`)
- **Fix Logic**:
  - `if (p.dateStr && p.dateStr !== 'Recent' && /\d/.test(p.dateStr))` now executes *before* relative labels ('Today' / 'Yesterday').
  - The `p.dateGroup === 'TODAY'` override has been completely removed.
  - Unit test added in `__tests__/billing.test.ts` to assert that historical transactions with `dateGroup: 'TODAY'` but calendar dates like "15 Jan 2026" return January 2026.
- **Verification Request**: Confirm that past transactions are never erroneously classified as today's revenue.

### 3. Multi-Month Past Dues Loop (`do ... while (cursor <= todayIso)`)
- **Location**: `src/context/GymContext.tsx` (in both `markMemberPaid` lines 440–453 and `recordCustomPayment` lines 620–635)
- **Fix Logic**:
  - Standardized the loop:
    ```ts
    do {
      cursor = calculateNextDueDate(cursor, durationMonths, settings.dueDatePolicy, preferredDay);
    } while (cursor <= todayIso);
    ```
- **Verification Request**: Confirm that settling balances for members whose dues were 2+ months in the past properly places `nextDueDate` into the future (`> todayIso`).

### 4. Isolated Legacy V2 Migration `JSON.parse`
- **Location**: `src/context/GymContext.tsx` (lines 230–360)
- **Fix Logic**:
  - Each legacy key (`storedMembers`, `storedPayments`, `storedSettings`) is parsed within its own isolated `try / catch` block.
  - Tracked with `loadedFromEnvelope`: if v3 envelope fails, fallback migration runs safely and immediately writes a clean v3 envelope so recovery is permanent.
- **Verification Request**: Confirm that corrupted data in one legacy key does not abort loading other valid keys.

---

## TASK 2: DEEP DEBUG & FINAL PRODUCTION STRESS TEST

Please conduct a final, exhaustive sweep across all files (`src/app/`, `src/components/`, `src/context/`, `src/utils/`, `src/services/`):

1. **Financial Edge Cases**:
   - Are there any situations where a partial payment results in negative dues or NaN?
   - How does the system behave when a member pays multiple months at once (e.g., ₹3,000 for a ₹1,000/mo plan)?
   - Are fees and dues accurate across month lengths (28, 29, 30, 31 days)?

2. **100% Offline Integrity**:
   - Confirm there are zero remote server calls, zero network fetches, and zero external cloud dependencies.
   - Verify `enqueueEnvelopeWrite` sequential queue handles rapid back-to-back operations without losing state.

3. **Runtime Stability & UI Safety**:
   - Are all array/object accesses guarded against `undefined` or `null`?
   - Are there any memory leaks, un-cancelled timers, or component re-render loops?
   - Are all dates Hermes-safe without ICU dependency?

---

### Expected Output:
1. **Patch Verification Table**: Status of the 4 recent patches (VERIFIED / NOT FIXED).
2. **Deep Debug Findings**: Any remaining bugs, edge cases, or potential failure points (or confirm 0 bugs remaining).
3. **Final Go / No-Go Verdict**: Clear statement on whether the app is ready for production APK release.
