import { Member, PaymentTransaction, GymSettings } from '../types';
import { toLocalISODate } from './format';

export const CURRENT_DATA_VERSION = 3;

export interface MigratedDataset {
  version: number;
  members: Member[];
  payments: PaymentTransaction[];
  settings?: GymSettings;
  receiptSeq?: number;
  memberSeq?: number;
}

// Derive next due date given billing start date, plan duration, and due policy
export const calculateNextDueDate = (
  billingStartDateStr: string,
  durationMonths: number,
  dueDatePolicy: string
): string => {
  const start = new Date(billingStartDateStr);
  const baseDate = !isNaN(start.getTime()) ? start : new Date();

  const next = new Date(baseDate.getFullYear(), baseDate.getMonth() + Math.max(1, durationMonths), 1);

  const policyLower = (dueDatePolicy || '').toLowerCase();
  if (policyLower.includes('joining')) {
    const originalDay = baseDate.getDate();
    // Clamp to days in target month (e.g. Feb 28/29)
    const daysInTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(originalDay, daysInTargetMonth));
  } else {
    const match = dueDatePolicy.match(/\d+/);
    const policyDay = match ? parseInt(match[0], 10) : 1;
    const daysInTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(policyDay, daysInTargetMonth));
  }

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
  const dueDatePolicy = raw.settings?.dueDatePolicy || '1st of every month';
  const todayStr = toLocalISODate(new Date());

  // 1. Migrate Members
  const migratedMembers: Member[] = raw.members.map((m) => {
    let durationMonths = m.planDurationMonths || 1;
    if (!m.planDurationMonths) {
      const lowerPlan = (m.plan || '').toLowerCase();
      if (lowerPlan.includes('annual') || lowerPlan.includes('12 month') || lowerPlan.includes('year')) {
        durationMonths = 12;
      } else if (lowerPlan.includes('quarter') || lowerPlan.includes('3 month')) {
        durationMonths = 3;
      } else {
        durationMonths = 1;
      }
    }

    const billingStartDate =
      m.billingStartDate ||
      (m.joinedDate && !isNaN(new Date(m.joinedDate).getTime())
        ? toLocalISODate(new Date(m.joinedDate))
        : todayStr);

    let nextDueDate = m.nextDueDate;
    if (!nextDueDate) {
      if (m.dueAmount === 0 && m.status === 'PAID') {
        // Active paid member: fees cleared for current period, next due in next cycle
        nextDueDate = calculateNextDueDate(todayStr, durationMonths, dueDatePolicy);
      } else {
        // Pending member: due date was/is in this cycle
        nextDueDate = calculateNextDueDate(billingStartDate, durationMonths, dueDatePolicy);
      }
    }

    const currentPeriodStr = new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' });
    const lastBilledPeriod =
      m.lastBilledPeriod ||
      (m.history && m.history.length > 0 && m.history[0].monthYear ? m.history[0].monthYear : currentPeriodStr);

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
