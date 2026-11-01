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

/**
 * Safely parses ISO dates ("2026-10-30"), full dates ("15 Aug 2024"),
 * or short display dates ("30 Oct") across Hermes (iOS/Android) and V8.
 */
export const parseFlexibleDate = (dateStr?: string): Date => {
  if (!dateStr || typeof dateStr !== 'string') return new Date();
  const trimmed = dateStr.trim();

  // 1. Direct ISO YYYY-MM-DD parse in local time
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    return new Date(y, m, d);
  }

  // 2. "DD MMM YYYY" or "DD MMM" parse (safe on Hermes)
  const dmyMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3,})(?:\s+(\d{4}))?$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const monthKey = dmyMatch[2].slice(0, 3).toLowerCase();
    const year = dmyMatch[3] ? parseInt(dmyMatch[3], 10) : new Date().getFullYear();
    if (MONTH_INDEX_MAP[monthKey] !== undefined) {
      return new Date(year, MONTH_INDEX_MAP[monthKey], day);
    }
  }

  // 3. Fallback standard Date constructor
  const parsed = new Date(trimmed);
  return !isNaN(parsed.getTime()) ? parsed : new Date();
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
  _dueDatePolicy?: string,
  preferredDay?: number
): string => {
  const baseDate = parseFlexibleDate(billingStartDateStr);
  const targetDay =
    preferredDay && preferredDay > 0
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

  // 1. Migrate Members
  const migratedMembers: Member[] = raw.members.map((m) => {
    const durationMonths = resolvePlanDurationMonths(m.plan, raw.settings, m.planDurationMonths);

    const billingStartDate = m.billingStartDate
      ? toLocalISODate(parseFlexibleDate(m.billingStartDate))
      : m.joinedDate
      ? toLocalISODate(parseFlexibleDate(m.joinedDate))
      : todayStr;

    let nextDueDate = m.nextDueDate;
    if (!nextDueDate) {
      if (m.dueAmount === 0 && m.status === 'PAID') {
        nextDueDate = calculateNextDueDate(todayStr, durationMonths, dueDatePolicy);
      } else {
        nextDueDate = calculateNextDueDate(billingStartDate, durationMonths, dueDatePolicy);
      }
    }

    const currentPeriodStr = formatMonthYearPeriod(new Date());
    // Fix Issue 2.2: Only default to currentPeriodStr if member's nextDueDate is in the future;
    // otherwise leave undefined so processRecurringBilling can bill overdue migrated members.
    const fallbackPeriod =
      nextDueDate && nextDueDate > todayStr ? currentPeriodStr : undefined;
    const lastBilledPeriod =
      m.lastBilledPeriod ||
      (m.history && m.history.length > 0 && m.history[0].monthYear
        ? m.history[0].monthYear
        : fallbackPeriod);

    return {
      ...m,
      billingStartDate,
      nextDueDate,
      planDurationMonths: durationMonths,
      lastBilledPeriod,
      pausedDueAmount: typeof m.pausedDueAmount === 'number' ? m.pausedDueAmount : undefined,
      isAbsent: Boolean(m.isAbsent),
      waivedPeriods: Array.isArray(m.waivedPeriods) ? m.waivedPeriods : [],
      advanceCredit: typeof m.advanceCredit === 'number' && m.advanceCredit > 0 ? m.advanceCredit : undefined,
      history: Array.isArray(m.history) ? m.history : [],
    };
  });

  // 2. Migrate Payments with Date Confidence Classification
  const VALID_MONTH_REGEX = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;
  const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}/;

  const migratedPayments: PaymentTransaction[] = raw.payments.map((p) => {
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