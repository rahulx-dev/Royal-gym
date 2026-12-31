import { Member, MemberHistoryItem, PaymentStatus, PaymentTransaction, GymSettings } from '../types';
import { toLocalISODate, formatMonthYearPeriod, formatFullDate } from './format';

export const CURRENT_DATA_VERSION = 3;

export interface MigratedDataset {
  version: number;
  members: Member[];
  payments: PaymentTransaction[];
  settings?: GymSettings;
  receiptSeq?: number;
  memberSeq?: number;
  didHealLegacyData?: boolean;
}

const rewindIsoMonths = (isoDate: string, months: number): string | undefined => {
  const isoMatch = isoDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!isoMatch) return undefined;
  const y = parseInt(isoMatch[1], 10);
  const m = parseInt(isoMatch[2], 10) - 1;
  const d = parseInt(isoMatch[3], 10);
  const steps = Math.max(1, months || 1);
  const targetMonthStart = new Date(y, m - steps, 1);
  const clamped = createClampedDate(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth(),
    d
  );
  return toLocalISODate(clamped);
};

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const createClampedDate = (year: number, monthIndex: number, day: number): Date => {
  const safeMonth = Math.max(0, Math.min(11, monthIndex));
  const maxDays = new Date(year, safeMonth + 1, 0).getDate();
  const safeDay = Math.max(1, Math.min(day, maxDays));
  return new Date(year, safeMonth, safeDay);
};

/**
 * Safely parses ISO dates ("2026-10-30"), slash dates ("15/08/2024"),
 * full dates ("15 Aug 2024"), or short display dates ("30 Oct")
 * across Hermes (iOS/Android) and V8 without month-overflow bugs.
 */
export const parseFlexibleDate = (dateStr?: string, fallback?: Date, fallbackYear?: number): Date => {
  const invalidFallback = fallback || new Date(NaN);
  if (!dateStr || typeof dateStr !== 'string') return invalidFallback;
  const trimmed = dateStr.trim();
  if (!trimmed) return invalidFallback;

  // 1. Direct ISO YYYY-MM-DD (or YYYY-MM-DDTHH:mm...) parse in local time
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    return createClampedDate(y, m, d);
  }

  // 2. "DD/MM/YYYY" or "DD-MM-YYYY" parse (safe on Hermes)
  const dmySlashMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmySlashMatch) {
    const d = parseInt(dmySlashMatch[1], 10);
    const m = parseInt(dmySlashMatch[2], 10) - 1;
    const y = parseInt(dmySlashMatch[3], 10);
    return createClampedDate(y, m, d);
  }

  // 3. "DD MMM YYYY" or "DD MMM" parse (also strips trailing "• HH:MM AM" if present)
  const dmyMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3,})(?:\s+(\d{4}))?/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const monthKey = dmyMatch[2].slice(0, 3).toLowerCase();
    const year = dmyMatch[3] ? parseInt(dmyMatch[3], 10) : (fallbackYear || new Date().getFullYear());
    if (MONTH_INDEX_MAP[monthKey] !== undefined) {
      return createClampedDate(year, MONTH_INDEX_MAP[monthKey], day);
    }
  }

  // 4. "MMMM YYYY" or "MMM YYYY" period string (defaults to 1st of month)
  const myMatch = trimmed.match(/^([A-Za-z]{3,})\s+(\d{4})$/);
  if (myMatch) {
    const monthKey = myMatch[1].slice(0, 3).toLowerCase();
    const year = parseInt(myMatch[2], 10);
    if (MONTH_INDEX_MAP[monthKey] !== undefined) {
      return new Date(year, MONTH_INDEX_MAP[monthKey], 1);
    }
  }

  // 5. Fallback standard Date constructor
  const parsed = new Date(trimmed);
  return !isNaN(parsed.getTime()) ? parsed : invalidFallback;
};

export const resolvePlanDurationMonths = (
  planName: string,
  settings?: GymSettings,
  existingDuration?: number
): number => {
  if (typeof existingDuration === 'number' && existingDuration > 0) {
    return existingDuration;
  }
  const cleanName = (planName || '').trim().toLowerCase();
  const matchedPlan = Array.isArray(settings?.plans)
    ? settings.plans.find(p => typeof p?.name === 'string' && p.name.trim().toLowerCase() === cleanName)
    : undefined;
  if (matchedPlan && matchedPlan.durationMonths > 0) {
    return matchedPlan.durationMonths;
  }
  const numMatch = cleanName.match(/(\d+)\s*month/i);
  if (numMatch) {
    const parsed = parseInt(numMatch[1], 10);
    if (parsed > 0) return parsed;
  }
  if (cleanName.includes('annual') || cleanName.includes('year')) return 12;
  if (cleanName.includes('half') || cleanName.includes('semi')) return 6;
  if (cleanName.includes('quarter')) return 3;
  return 1;
};

// Derive next due date given billing start date, plan duration, and anchor day
export const calculateNextDueDate = (
  billingStartDateStr: string,
  durationMonths: number,
  dueDatePolicy?: string,
  preferredDay?: number
): string => {
  const parsed = parseFlexibleDate(billingStartDateStr);
  const baseDate = !isNaN(parsed.getTime()) ? parsed : new Date();
  const isFirstOfMonthPolicy =
    typeof dueDatePolicy === 'string' &&
    dueDatePolicy.toLowerCase().includes('1st of every month');

  const targetDay = isFirstOfMonthPolicy
    ? 1
    : preferredDay && preferredDay > 0
    ? preferredDay
    : !isNaN(baseDate.getDate()) && baseDate.getDate() > 0
    ? baseDate.getDate()
    : 1;

  const monthsToAdd = Math.max(1, durationMonths || 1);
  const targetYear = baseDate.getFullYear();
  const targetMonth = baseDate.getMonth() + monthsToAdd;

  const daysInTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(targetDay, daysInTargetMonth);

  const next = new Date(targetYear, targetMonth, clampedDay);
  return toLocalISODate(next);
};

/**
 * Clamps a (year, month, day) selection to valid calendar bounds and <= maxDate.
 */
export const clampDateSelectionToMax = (
  year: number,
  month: number,
  day: number,
  maxDate: Date = new Date()
): { year: number; month: number; day: number } => {
  const maxYear = maxDate.getFullYear();
  const maxMonth = maxDate.getMonth();
  const maxDay = maxDate.getDate();

  const clampedYear = Math.min(year, maxYear);
  let clampedMonth = Math.max(0, Math.min(11, month));
  if (clampedYear === maxYear && clampedMonth > maxMonth) {
    clampedMonth = maxMonth;
  }

  const daysInMonth = new Date(clampedYear, clampedMonth + 1, 0).getDate();
  let clampedDay = Math.max(1, Math.min(day, daysInMonth));
  if (clampedYear === maxYear && clampedMonth === maxMonth && clampedDay > maxDay) {
    clampedDay = maxDay;
  }

  return { year: clampedYear, month: clampedMonth, day: clampedDay };
};

// Migrate dataset safely to v3
export const migrateToV3 = (raw: {
  version?: number | string;
  members: Member[];
  payments: PaymentTransaction[];
  settings?: GymSettings;
  receiptSeq?: number;
  memberSeq?: number;
}): MigratedDataset => {
  const dueDatePolicy = raw.settings?.dueDatePolicy || 'Same day as joining date';
  const todayStr = toLocalISODate(new Date());
  const currentPeriodStr = formatMonthYearPeriod(new Date());

  const toFiniteNumber = (val: unknown, fallback = 0): number => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      return Number.isFinite(parsed) ? parsed : fallback;
    }
    return fallback;
  };

  const toCleanString = (val: unknown, fallback = ''): string => {
    if (typeof val === 'string') return val.trim() || fallback;
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    return fallback;
  };

  const buildInitials = (name: string): string => {
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return 'M';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return words
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  };

  // Index raw payments by memberId once (O(P)) for legacy discount healing
  const rawPaymentsList = Array.isArray(raw.payments) ? raw.payments : [];
  const paymentsByMember = new Map<string, PaymentTransaction[]>();
  for (let i = 0; i < rawPaymentsList.length; i++) {
    const p = rawPaymentsList[i];
    if (!p || typeof p !== 'object' || !p.memberId) continue;
    const list = paymentsByMember.get(p.memberId);
    if (list) list.push(p);
    else paymentsByMember.set(p.memberId, [p]);
  }
  const removedZeroAdvanceTxnIds = new Set<string>();
  const healedPaymentTotalFeeById = new Map<string, number>();
  let didHealLegacyData = false;

  // Reserve existing keys before generating any, including keys in later rows.
  function legacyKey(prefix: string, keys: unknown[]) {
    const reserved = new Set(keys.map(key => toCleanString(key)));
    let cursor = 1;
    return (value: unknown, index: number) => {
      const key = toCleanString(value);
      if (key) return key;
      cursor = Math.max(cursor, index + 1);
      while (reserved.has(prefix + cursor)) cursor++;
      didHealLegacyData = true;
      return prefix + cursor++;
    };
  }
  const memberId = legacyKey('MEM-', Array.isArray(raw.members) ? raw.members.map(m => m?.id) : []);
  const paymentId = legacyKey('PAY-', rawPaymentsList.map(p => p?.id));
  const receipt = legacyKey('RG-', rawPaymentsList.map(p => p?.receiptNumber));

  // 1. Migrate Members
  const migratedMembers: Member[] = (Array.isArray(raw.members) ? raw.members : [])
    .filter((m): m is Member => Boolean(m && typeof m === 'object'))
    .map((m, index) => {
      const id = memberId(m.id, index);
      const fullName = toCleanString(
        m.fullName,
        toCleanString((m as { name?: unknown }).name, 'Member')
      );
      const phone = toCleanString(m.phone, '');
      const initials = toCleanString(m.initials, buildInitials(fullName)).slice(0, 3).toUpperCase();
      const plan = toCleanString(m.plan, '1 Month');
      const joinedDate = toCleanString(m.joinedDate, formatFullDate(new Date()));

      const durationMonths = resolvePlanDurationMonths(plan, raw.settings, m.planDurationMonths);

      const parsedBillingStart =
        typeof m.billingStartDate === 'string' && m.billingStartDate
          ? parseFlexibleDate(m.billingStartDate)
          : null;
      const parsedJoined = joinedDate ? parseFlexibleDate(joinedDate) : null;

      const billingStartDate =
        parsedBillingStart && !isNaN(parsedBillingStart.getTime())
          ? toLocalISODate(parsedBillingStart)
          : parsedJoined && !isNaN(parsedJoined.getTime())
          ? toLocalISODate(parsedJoined)
          : todayStr;

      const preferredDay =
        parsedJoined && !isNaN(parsedJoined.getTime())
          ? parsedJoined.getDate()
          : parsedBillingStart && !isNaN(parsedBillingStart.getTime())
          ? parsedBillingStart.getDate()
          : 1;

      let nextDueDate: string | undefined = undefined;
      if (typeof m.nextDueDate === 'string' && m.nextDueDate) {
        const parsedNext = parseFlexibleDate(m.nextDueDate);
        if (!isNaN(parsedNext.getTime())) {
          nextDueDate = toLocalISODate(parsedNext);
        }
      }

      const rawHistory = Array.isArray(m.history)
        ? m.history.filter((h): h is MemberHistoryItem => Boolean(h && typeof h === 'object' && !Array.isArray(h)))
            .map((h, i) => ({
              ...h,
              id: toCleanString(h.id, id + '-history-' + i),
              details: typeof h.details === 'string' ? h.details : '',
              date: toCleanString(h.date),
              monthYear: toCleanString(h.monthYear),
              amount: toFiniteNumber(h.amount),
              receiptNumber: toCleanString(h.receiptNumber) || undefined,
              planName: toCleanString(h.planName) || undefined,
            }))
        : [];
      let normalizedDue = Math.max(0, toFiniteNumber(m.dueAmount, 0));
      let normalizedStatus: PaymentStatus =
        m.status === 'PAID' || m.status === 'PENDING' || m.status === 'PARTIAL'
          ? m.status
          : normalizedDue === 0
          ? 'PAID'
          : 'PENDING';

      // Clean up legacy settled Pending due slips when the member has zero active due
      let safeHistory =
        normalizedDue === 0 && normalizedStatus === 'PAID'
          ? rawHistory.filter(
              (h) =>
                h.status !== 'Pending' ||
                Boolean(h.id?.startsWith('HIS-REF')) ||
                /\(REFUNDED\)/i.test(h.details || '')
            )
          : rawHistory;

      if (!nextDueDate) {
        if (normalizedDue === 0 && normalizedStatus === 'PAID') {
          nextDueDate = calculateNextDueDate(todayStr, durationMonths, dueDatePolicy, preferredDay);
        } else {
          nextDueDate = calculateNextDueDate(
            billingStartDate,
            durationMonths,
            dueDatePolicy,
            preferredDay
          );
        }
      }

      // Normalize legacy YYYY-MM or bad slice strings ("02 Nov ") into canonical "Month YYYY"
      let normalizedLastBilled =
        typeof m.lastBilledPeriod === 'string' ? m.lastBilledPeriod : undefined;
      if (normalizedLastBilled && /^\d{4}-\d{2}$/.test(normalizedLastBilled.trim())) {
        const [yStr, mStr] = normalizedLastBilled.trim().split('-');
        normalizedLastBilled = formatMonthYearPeriod(
          new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1, 1)
        );
      } else if (
        normalizedLastBilled &&
        !/^[A-Za-z]+\s+\d{4}$/.test(normalizedLastBilled.trim())
      ) {
        normalizedLastBilled = undefined;
      }

      // Only default to currentPeriodStr if member's nextDueDate is in the future;
      // otherwise leave undefined so processRecurringBilling can bill overdue migrated members.
      const fallbackPeriod =
        nextDueDate && nextDueDate > todayStr ? currentPeriodStr : undefined;
      let lastBilledPeriod =
        normalizedLastBilled ||
        (safeHistory.length > 0 && typeof safeHistory[0].monthYear === 'string' && safeHistory[0].monthYear
          ? safeHistory[0].monthYear
          : fallbackPeriod);

      const normalizedPlanFee =
        typeof m.planFee === 'number' && Number.isFinite(m.planFee)
          ? Math.max(0, m.planFee)
          : toFiniteNumber(
              m.planFee,
              typeof raw.settings?.monthlyFee === 'number' && Number.isFinite(raw.settings.monthlyFee) && raw.settings.monthlyFee >= 0
                ? raw.settings.monthlyFee
                : 500
            );
      const normalizedTotalPaid = Math.max(0, toFiniteNumber(m.totalPaid, 0));
      const normalizedAdmissionFee = Math.max(0, toFiniteNumber(m.admissionFee, 0));
      const rawDiscount = Math.max(0, toFiniteNumber(m.discount, 0));
      let normalizedDiscount: number | undefined = rawDiscount > 0 ? rawDiscount : undefined;
      let normalizedAdvance: number | undefined =
        typeof m.advanceCredit === 'number' && Number.isFinite(m.advanceCredit) && m.advanceCredit > 0
          ? m.advanceCredit
          : undefined;
      let normalizedDueStatusText =
        typeof m.dueStatusText === 'string' && m.dueStatusText.trim()
          ? m.dueStatusText
          : normalizedDue > 0
          ? `Due ₹${normalizedDue}`
          : 'All Clear';

      // Auto-heal legacy pre-fix members whose one-time initial joining discount
      // (e.g. ₹300 admission waiver) was mistakenly saved as permanent recurring `discount`.
      if (rawDiscount > 0 && !m.discountExplicit) {
        const memberTxns = paymentsByMember.get(id) || [];
        const regularTxns = memberTxns.filter(
          (p) => p.status !== 'Refunded' && p.subMode !== 'Advance Credit'
        );
        const initialTxn = regularTxns.length > 0 ? regularTxns[regularTxns.length - 1] : undefined;
        const initialHistory = safeHistory.find((h) => /Initial payment/i.test(h.details || ''));
        const initialPaidAmt =
          initialTxn && typeof initialTxn.amount === 'number'
            ? initialTxn.amount
            : initialHistory && typeof initialHistory.amount === 'number'
            ? initialHistory.amount
            : null;

        const isImpossibleRecurringDiscount =
          normalizedPlanFee > 0 && rawDiscount >= normalizedPlanFee;
        const matchesOneTimeJoiningDiscount =
          initialPaidAmt !== null &&
          initialPaidAmt < normalizedPlanFee + normalizedAdmissionFee &&
          initialPaidAmt + rawDiscount === normalizedPlanFee + normalizedAdmissionFee;
        const matchesPayLaterJoiningDiscount =
          initialPaidAmt === null &&
          normalizedTotalPaid === 0 &&
          normalizedDue > 0 &&
          normalizedDue < normalizedPlanFee + normalizedAdmissionFee &&
          normalizedDue + rawDiscount === normalizedPlanFee + normalizedAdmissionFee;

        if (
          isImpossibleRecurringDiscount ||
          matchesOneTimeJoiningDiscount ||
          matchesPayLaterJoiningDiscount
        ) {
          didHealLegacyData = true;
          const oldNetPlan = Math.max(0, normalizedPlanFee - rawDiscount);
          normalizedDiscount = undefined;

          // A. Heal bogus ₹0 Advance Credit auto-renewals caused by discount === planFee
          const zeroAdvTxns = memberTxns.filter(
            (p) => p.subMode === 'Advance Credit' && (p.amount || 0) === 0
          );
          if (zeroAdvTxns.length > 0) {
            zeroAdvTxns.forEach((zt) => removedZeroAdvanceTxnIds.add(zt.id));
            const earliestZeroAdv = zeroAdvTxns[zeroAdvTxns.length - 1];
            if (earliestZeroAdv.previousNextDueDate) {
              nextDueDate = earliestZeroAdv.previousNextDueDate;
            } else if (nextDueDate) {
              const rewound = rewindIsoMonths(nextDueDate, durationMonths * zeroAdvTxns.length);
              if (rewound) nextDueDate = rewound;
            }
            if (earliestZeroAdv.previousLastBilledPeriod) {
              lastBilledPeriod = earliestZeroAdv.previousLastBilledPeriod;
            } else if (nextDueDate) {
              const rewoundPrev = rewindIsoMonths(nextDueDate, durationMonths);
              if (rewoundPrev) {
                const parsedPrev = parseFlexibleDate(rewoundPrev);
                if (!isNaN(parsedPrev.getTime())) {
                  lastBilledPeriod = formatMonthYearPeriod(parsedPrev);
                }
              }
            }
            const removedReceipts = new Set(
              zeroAdvTxns.map((zt) => zt.receiptNumber).filter(Boolean)
            );
            safeHistory = safeHistory.filter(
              (h) =>
                !(
                  (h.amount || 0) === 0 &&
                  h.status === 'Cleared' &&
                  (/Auto-Renewal via Advance Credit/i.test(h.details || '') ||
                    (h.receiptNumber && removedReceipts.has(h.receiptNumber)))
                )
            );
          }

          // B. Heal discounted overpayment extra cycle + excess advanceCredit (e.g. M-247 / M-212)
          if (oldNetPlan > 0 && normalizedPlanFee > oldNetPlan) {
            for (const p of regularTxns) {
              if (
                p !== initialTxn &&
                p.status === 'Completed' &&
                p.totalFee === oldNetPlan &&
                p.amount > oldNetPlan &&
                p.amount <= normalizedPlanFee
              ) {
                const excessCredited = p.amount - oldNetPlan;
                const extraCycles = Math.floor(excessCredited / oldNetPlan);
                const leftoverAdv = excessCredited % oldNetPlan;

                if (extraCycles > 0 && nextDueDate) {
                  const rewound = rewindIsoMonths(nextDueDate, extraCycles * durationMonths);
                  if (rewound) nextDueDate = rewound;
                }
                if (leftoverAdv > 0 && normalizedAdvance && normalizedAdvance > 0) {
                  const nextAdv = Math.max(0, normalizedAdvance - leftoverAdv);
                  normalizedAdvance = nextAdv > 0 ? nextAdv : undefined;
                }
                if (p.amount < normalizedPlanFee) {
                  normalizedDue += normalizedPlanFee - p.amount;
                }
                healedPaymentTotalFeeById.set(p.id, normalizedPlanFee);
                safeHistory = safeHistory.map((h) =>
                  h.receiptNumber && h.receiptNumber === p.receiptNumber
                    ? { ...h, totalFee: normalizedPlanFee }
                    : h
                );
              }
            }
          }

          // C. Heal discounted accrued dues (e.g. ₹200 / ₹300 / ₹400 back to full ₹500)
          if (
            normalizedDue > 0 &&
            normalizedDue + rawDiscount === normalizedPlanFee + normalizedAdmissionFee &&
            initialPaidAmt === null &&
            normalizedTotalPaid === 0
          ) {
            // Pay-Later member: initial joining discount was legitimate one-time admission/first-cycle discount;
            // only clear recurring `discount` so NEXT cycle bills full planFee without erasing their joining concession.
          } else if (normalizedDue > 0 && oldNetPlan > 0 && normalizedPlanFee > oldNetPlan) {
            const ratio = normalizedDue / oldNetPlan;
            if (Number.isInteger(ratio) && ratio >= 1 && ratio <= 12) {
              const oldTotalDue = normalizedDue;
              normalizedDue = normalizedPlanFee * ratio;
              normalizedDueStatusText = `Due ₹${normalizedDue}`;
              safeHistory = safeHistory.map((h) => {
                if (
                  h.status === 'Pending' &&
                  (h.totalFee === oldTotalDue || h.remainingBalance === oldTotalDue)
                ) {
                  return {
                    ...h,
                    totalFee: normalizedDue,
                    remainingBalance: normalizedDue,
                    details: (h.details || '').replace(`₹${oldTotalDue}`, `₹${normalizedDue}`),
                  };
                }
                return h;
              });
            }
          }

          if (normalizedDue === 0) {
            normalizedDueStatusText =
              normalizedAdvance && normalizedAdvance > 0
                ? `Advance: ₹${normalizedAdvance}`
                : 'Fees Cleared';
          }
        }
      }

      if (
        normalizedDiscount !== undefined &&
        normalizedPlanFee > 0 &&
        normalizedDiscount >= normalizedPlanFee
      ) {
        normalizedDiscount = Math.max(0, normalizedPlanFee - 1) || undefined;
        didHealLegacyData = true;
      }

      const netPlanFee = Math.max(0, normalizedPlanFee - (normalizedDiscount || 0));

      // Heal accrued-cycle settlement period trap:
      // When a member settled an already-accrued due (e.g. Nov 18 accrual paid on Dec 01),
      // previous code stamped `lastBilledPeriod = 'December 2026'` even though `nextDueDate`
      // was still `'2026-12-18'`, suppressing billing on Dec 18 until Jan 1.
      if (normalizedDue === 0 && nextDueDate && lastBilledPeriod) {
        const parsedAnchor = parseFlexibleDate(nextDueDate);
        if (!isNaN(parsedAnchor.getTime())) {
          const anchorPeriod = formatMonthYearPeriod(parsedAnchor);
          if (lastBilledPeriod === anchorPeriod) {
            const memberTxns = paymentsByMember.get(id) || [];
            const settledAccruedTxn = memberTxns.find(
              (p) =>
                p.status === 'Completed' &&
                p.subMode !== 'Advance Credit' &&
                p.previousNextDueDate === nextDueDate
            );
            if (settledAccruedTxn) {
              const prevCycleStartIso = rewindIsoMonths(nextDueDate, durationMonths);
              if (prevCycleStartIso) {
                const parsedPrevCycle = parseFlexibleDate(prevCycleStartIso);
                if (!isNaN(parsedPrevCycle.getTime())) {
                  lastBilledPeriod = formatMonthYearPeriod(parsedPrevCycle);
                  didHealLegacyData = true;
                }
              }
            }
          }
        }
      }

      let normalizedAdmissionStatus: 'Paid' | 'Waived' | 'Pending' =
        m.admissionStatus === 'Waived' || m.admissionStatus === 'Paid' || m.admissionStatus === 'Pending'
          ? m.admissionStatus
          : normalizedAdmissionFee === 0 ||
            (normalizedDue === 0 && normalizedStatus === 'PAID') ||
            (normalizedTotalPaid >= normalizedAdmissionFee &&
              (normalizedDue === 0 || normalizedDue <= netPlanFee))
          ? 'Paid'
          : 'Pending';

      if (normalizedDue === 0 && normalizedStatus !== 'PAID') {
        normalizedStatus = 'PAID';
        didHealLegacyData = true;
      } else if (normalizedDue > 0 && normalizedStatus === 'PARTIAL') {
        const expectedFullCycle =
          netPlanFee + (normalizedAdmissionStatus === 'Pending' ? normalizedAdmissionFee : 0);
        if (expectedFullCycle > 0 && normalizedDue >= expectedFullCycle) {
          normalizedStatus = 'PENDING';
          didHealLegacyData = true;
        }
      }

      return {
        ...m,
        id,
        fullName,
        phone,
        initials,
        plan,
        joinedDate,
        status: normalizedStatus,
        dueStatusText: normalizedDueStatusText,
        dueAmount: normalizedDue,
        planFee: Math.max(0, normalizedPlanFee),
        totalPaid: normalizedTotalPaid,
        admissionFee: normalizedAdmissionFee,
        admissionStatus: normalizedAdmissionStatus,
        discount: normalizedDiscount,
        billingStartDate,
        nextDueDate,
        planDurationMonths: durationMonths,
        lastBilledPeriod,
        pausedDueAmount:
          typeof m.pausedDueAmount === 'number' && Number.isFinite(m.pausedDueAmount)
            ? m.pausedDueAmount
            : undefined,
        isAbsent: Boolean(m.isAbsent),
        waivedPeriods: Array.isArray(m.waivedPeriods)
          ? m.waivedPeriods.filter((w): w is string => typeof w === 'string')
          : [],
        advanceCredit: normalizedAdvance,
        history: safeHistory,
      };
    });

  // 2. Migrate Payments with Date Confidence Classification
  const VALID_MONTH_REGEX = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;
  const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}/;
  const VALID_DATE_GROUPS = new Set(['TODAY', 'YESTERDAY', 'THIS_WEEK', 'EARLIER']);
  const VALID_PAYMENT_STATUSES = new Set(['Completed', 'Pending', 'Refunded']);

  const migratedPayments: PaymentTransaction[] = (
    Array.isArray(raw.payments) ? raw.payments : []
  )
    .filter((p): p is PaymentTransaction => Boolean(p && typeof p === 'object') && !removedZeroAdvanceTxnIds.has(p.id))
    .map((p, index) => {
      const now = new Date();
      let dateStr = toCleanString(p.dateStr, '');
      let createdAt =
        typeof p.createdAt === 'string' && p.createdAt && !isNaN(new Date(p.createdAt).getTime())
          ? p.createdAt
          : undefined;
      let confidence: 'exact' | 'legacy' | 'unknown' = 'unknown';

      if (createdAt) {
        confidence = 'exact';
      } else if (dateStr === 'Today' || dateStr === 'Yesterday') {
        const anchor = new Date(now);
        if (dateStr === 'Yesterday') {
          anchor.setDate(anchor.getDate() - 1);
        }
        dateStr = formatFullDate(anchor);
        createdAt = anchor.toISOString();
        confidence = 'exact';
        didHealLegacyData = true;
      } else if (
        dateStr &&
        (VALID_MONTH_REGEX.test(dateStr) || ISO_DATE_REGEX.test(dateStr))
      ) {
        confidence = 'legacy';
      } else {
        confidence = 'unknown';
      }

      const memberName = toCleanString(p.memberName, 'Member');
      const healedTotalFee = healedPaymentTotalFeeById.get(p.id);
      const normalizedMode =
        String(p.mode || '').trim().toUpperCase() === 'CASH' ? 'CASH' : 'UPI';

      return {
        ...p,
        id: paymentId(p.id, index),
        receiptNumber: receipt(p.receiptNumber, index),
        memberId: toCleanString(p.memberId, ''),
        memberName,
        periodLabel: toCleanString(p.periodLabel) || undefined,
        planName: toCleanString(p.planName) || undefined,
        subMode: toCleanString(p.subMode) || undefined,
        memberPhone: toCleanString(p.memberPhone, ''),
        memberInitials: toCleanString(p.memberInitials, buildInitials(memberName)).slice(0, 3).toUpperCase(),
        dateStr,
        ...(createdAt ? { createdAt } : {}),
        time: toCleanString(p.time, ''),
        dateGroup: VALID_DATE_GROUPS.has(p.dateGroup) ? p.dateGroup : 'EARLIER',
        status: VALID_PAYMENT_STATUSES.has(p.status) ? p.status : 'Completed',
        mode: normalizedMode,
        amount: Math.max(0, toFiniteNumber(p.amount, 0)),
        ...(healedTotalFee !== undefined ? { totalFee: healedTotalFee } : {}),
        dateConfidence: confidence,
      };
    });

  return {
    version: CURRENT_DATA_VERSION,
    members: migratedMembers,
    payments: migratedPayments,
    settings: raw.settings,
    receiptSeq: raw.receiptSeq,
    memberSeq: raw.memberSeq,
    didHealLegacyData,
  };
};