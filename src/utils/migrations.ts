import { Member, PaymentTransaction, GymSettings } from '../types';
import { toLocalISODate, formatMonthYearPeriod } from './format';

export const CURRENT_DATA_VERSION = 3;

export interface MigratedDataset {
  version: number;
  members: Member[];
  payments: PaymentTransaction[];
  settings?: GymSettings;
  receiptSeq?: number;
  memberSeq?: number;
}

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
  const matchedPlan = settings?.plans?.find((p) => p.name.trim().toLowerCase() === cleanName);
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

  // 1. Migrate Members
  const migratedMembers: Member[] = (Array.isArray(raw.members) ? raw.members : []).map((m) => {
    const durationMonths = resolvePlanDurationMonths(m.plan, raw.settings, m.planDurationMonths);

    const parsedBillingStart = m.billingStartDate ? parseFlexibleDate(m.billingStartDate) : null;
    const parsedJoined = m.joinedDate ? parseFlexibleDate(m.joinedDate) : null;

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
    if (m.nextDueDate) {
      const parsedNext = parseFlexibleDate(m.nextDueDate);
      if (!isNaN(parsedNext.getTime())) {
        nextDueDate = toLocalISODate(parsedNext);
      }
    }

    if (!nextDueDate) {
      if (m.dueAmount === 0 && m.status === 'PAID') {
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
    let normalizedLastBilled = m.lastBilledPeriod;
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
    const lastBilledPeriod =
      normalizedLastBilled ||
      (m.history && m.history.length > 0 && m.history[0].monthYear
        ? m.history[0].monthYear
        : fallbackPeriod);

    return {
      ...m,
      dueAmount: Math.max(0, Number(m.dueAmount || 0)),
      planFee: Number(m.planFee || raw.settings?.monthlyFee || 500),
      totalPaid: Math.max(0, Number(m.totalPaid || 0)),
      billingStartDate,
      nextDueDate,
      planDurationMonths: durationMonths,
      lastBilledPeriod,
      pausedDueAmount: typeof m.pausedDueAmount === 'number' ? m.pausedDueAmount : undefined,
      isAbsent: Boolean(m.isAbsent),
      waivedPeriods: Array.isArray(m.waivedPeriods) ? m.waivedPeriods : [],
      advanceCredit:
        typeof m.advanceCredit === 'number' && m.advanceCredit > 0 ? m.advanceCredit : undefined,
      history: Array.isArray(m.history) ? m.history : [],
    };
  });

  // 2. Migrate Payments with Date Confidence Classification
  const VALID_MONTH_REGEX = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;
  const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}/;

  const migratedPayments: PaymentTransaction[] = (
    Array.isArray(raw.payments) ? raw.payments : []
  ).map((p) => {
    let confidence: 'exact' | 'legacy' | 'unknown' = 'unknown';

    if (p.createdAt && !isNaN(new Date(p.createdAt).getTime())) {
      confidence = 'exact';
    } else if (
      p.dateStr &&
      (p.dateStr === 'Today' ||
        p.dateStr === 'Yesterday' ||
        p.dateGroup === 'TODAY' ||
        p.dateGroup === 'YESTERDAY' ||
        VALID_MONTH_REGEX.test(p.dateStr) ||
        ISO_DATE_REGEX.test(p.dateStr))
    ) {
      confidence = 'legacy';
    } else {
      confidence = 'unknown';
    }

    return {
      ...p,
      amount: Math.max(0, Number(p.amount || 0)),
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
  };
};