import {
  Member,
  MemberHistoryItem,
  PaymentTransaction,
  PaymentReceipt,
  GymSettings,
  GymPlanConfig,
  PaymentStatus,
} from '../types';
import {
  formatDate,
  formatFullDate,
  formatTime,
  formatMonthYearPeriod,
  formatShortMonthYear,
  toLocalISODate,
  generateUniqueId,
} from './format';
import {
  calculateNextDueDate,
  parseFlexibleDate,
  resolvePlanDurationMonths,
} from './migrations';

export interface MemberDueStatusResult {
  dueStatusText: string;
  status: PaymentStatus;
  dueAmount: number;
  isOverdue: boolean;
  daysRemainingOrOverdue: number;
}

interface CachedMemberDueEntry {
  sig: string;
  result: MemberDueStatusResult;
}

const memberDueStatusCache = new WeakMap<Member, CachedMemberDueEntry>();

/**
 * Computes live due status, overdue days, and remaining amount for a member.
 * Uses WeakMap memoization per Member object reference so 5,000+ rosters recompute
 * only changed members in O(1). Supports referenceDate for deterministic testing.
 */
export const computeMemberDueStatus = (
  member: Member,
  settings: GymSettings,
  referenceDate?: Date
): MemberDueStatusResult => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const sig = `${todayIso}|${Boolean(settings.absentMonthPolicy)}|${Boolean(member.isArchived)}|${Boolean(member.isAbsent)}|${member.dueAmount}|${member.planFee}|${member.discount || 0}|${member.advanceCredit || 0}|${member.nextDueDate || ''}|${member.joinedDate || ''}|${member.billingStartDate || ''}|${member.status}|${member.waivedPeriods ? member.waivedPeriods.join(',') : ''}`;
  const cached = memberDueStatusCache.get(member);
  if (cached && cached.sig === sig) {
    return cached.result;
  }

  const finish = (res: MemberDueStatusResult): MemberDueStatusResult => {
    memberDueStatusCache.set(member, { sig, result: res });
    return res;
  };

  if (member.isArchived) {
    return finish({
      dueStatusText: 'Archived Member',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    });
  }

  // Absent Month Policy: freeze dues when member is marked absent
  if (settings.absentMonthPolicy && member.isAbsent) {
    return finish({
      dueStatusText: 'Absent (Fee Paused by Policy)',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    });
  }

  const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // If fee was explicitly waived for the current period and dueAmount is 0, keep Paid/Waived
  if (
    member.dueAmount === 0 &&
    Array.isArray(member.waivedPeriods) &&
    member.waivedPeriods.length > 0
  ) {
    const currentPeriod = formatMonthYearPeriod(now);
    const currentIsoPeriod = todayIso.slice(0, 7);
    if (
      member.waivedPeriods.includes(currentPeriod) ||
      member.waivedPeriods.includes(currentIsoPeriod)
    ) {
      return finish({
        dueStatusText: 'Waived',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      });
    }
  }

  let targetDueDate: Date;
  if (member.nextDueDate) {
    const parsedNextDue = parseFlexibleDate(member.nextDueDate);
    targetDueDate = !isNaN(parsedNextDue.getTime())
      ? parsedNextDue
      : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else {
    const parsedJoined = parseFlexibleDate(member.joinedDate || member.billingStartDate || '');
    const dueDay =
      !isNaN(parsedJoined.getTime()) && parsedJoined.getDate() > 0 ? parsedJoined.getDate() : 1;
    const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    targetDueDate = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, daysInThisMonth));
  }

  const targetZero = new Date(
    targetDueDate.getFullYear(),
    targetDueDate.getMonth(),
    targetDueDate.getDate()
  );
  const diffTime = todayZero.getTime() - targetZero.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (member.dueAmount > 0) {
    const effectiveStoredDue = Math.max(0, member.dueAmount - (member.advanceCredit || 0));
    if (effectiveStoredDue === 0) {
      const remainingAdvance = Math.max(0, (member.advanceCredit || 0) - member.dueAmount);
      return finish({
        dueStatusText: remainingAdvance > 0 ? `Advance: ₹${remainingAdvance}` : 'Covered by Advance',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      });
    }
    const displayStatus: PaymentStatus =
      member.status === 'PARTIAL' && diffDays <= 0 ? 'PARTIAL' : 'PENDING';
    if (diffDays > 0) {
      return finish({
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: effectiveStoredDue,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      });
    } else if (diffDays === 0) {
      return finish({
        dueStatusText: 'Due today',
        status: displayStatus,
        dueAmount: effectiveStoredDue,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      });
    } else {
      const daysLeft = Math.abs(diffDays);
      return finish({
        dueStatusText:
          member.status === 'PARTIAL'
            ? `₹${effectiveStoredDue} remaining`
            : `Due in ${daysLeft} day${daysLeft > 1 ? 's' : ''}`,
        status: displayStatus,
        dueAmount: effectiveStoredDue,
        isOverdue: false,
        daysRemainingOrOverdue: daysLeft,
      });
    }
  }

  if (diffDays > 0) {
    const netPlanFee = Math.max(0, (member.planFee || 500) - (member.discount || 0));
    const effectiveDue = Math.max(0, netPlanFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return finish({
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      });
    } else {
      return finish({
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      });
    }
  } else if (diffDays === 0) {
    const netPlanFee = Math.max(0, (member.planFee || 500) - (member.discount || 0));
    const effectiveDue = Math.max(0, netPlanFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return finish({
        dueStatusText: 'Due today',
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      });
    } else {
      return finish({
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      });
    }
  } else {
    const daysLeft = Math.abs(diffDays);
    return finish({
      dueStatusText:
        (member.advanceCredit || 0) > 0 ? `Advance: ₹${member.advanceCredit}` : 'Fees Cleared',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: daysLeft,
    });
  }
};

/**
 * Returns non-negative integer days until a member's nextDueDate relative to today's midnight,
 * or null if no valid nextDueDate exists (or already past due).
 */
export const getDaysUntilNextDue = (
  member: Member,
  referenceDate?: Date
): number | null => {
  if (!member.nextDueDate) return null;
  const parsedNextDue = parseFlexibleDate(member.nextDueDate);
  if (isNaN(parsedNextDue.getTime())) return null;

  const now = referenceDate || new Date();
  const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetZero = new Date(
    parsedNextDue.getFullYear(),
    parsedNextDue.getMonth(),
    parsedNextDue.getDate()
  );
  return Math.round((targetZero.getTime() - todayZero.getTime()) / (1000 * 60 * 60 * 24));
};

/**
 * Returns true if a currently settled (PAID) active member's next renewal falls
 * within the next `windowDays` days (default 3) and isn't already covered by advance credit.
 */
export const isMemberDueSoon = (
  member: Member,
  settings: GymSettings,
  windowDays = 3,
  referenceDate?: Date
): boolean => {
  if (member.isArchived) return false;
  if (settings.absentMonthPolicy && member.isAbsent) return false;
  if (member.dueAmount > 0 || member.status !== 'PAID') return false;

  const netPlanFee = Math.max(0, (member.planFee || 500) - (member.discount || 0));
  if (netPlanFee > 0 && (member.advanceCredit || 0) >= netPlanFee) {
    return false;
  }

  const daysUntil = getDaysUntilNextDue(member, referenceDate);
  if (daysUntil === null) return false;
  return daysUntil >= 0 && daysUntil <= windowDays;
};

interface CachedPaymentDateEntry {
  sig: string;
  time: number;
  confidence: 'exact' | 'legacy' | 'unknown';
}

const paymentDateCache = new WeakMap<PaymentTransaction, CachedPaymentDateEntry>();

/**
 * Parses payment transaction date with confidence tagging and O(1) WeakMap memoization.
 * Prioritizes `createdAt` and explicit calendar strings in `dateStr` BEFORE
 * checking relative labels ('Today' / 'Yesterday') so legacy records with
 * `dateGroup: 'TODAY'` and a past `dateStr` ("15 Jan 2026") are never misclassified as today.
 */
export const parsePaymentDate = (
  p: PaymentTransaction
): { date: Date; confidence: 'exact' | 'legacy' | 'unknown' } => {
  const sig = `${p.createdAt || ''}|${p.dateStr || ''}|${p.periodLabel || ''}`;
  const isRelativeStr = p.dateStr === 'Today' || p.dateStr === 'Yesterday';
  if (!isRelativeStr) {
    const cached = paymentDateCache.get(p);
    if (cached && cached.sig === sig) {
      return { date: new Date(cached.time), confidence: cached.confidence };
    }
  }

  let result: { date: Date; confidence: 'exact' | 'legacy' | 'unknown' };

  if (p.createdAt) {
    const d = new Date(p.createdAt);
    if (!isNaN(d.getTime())) {
      result = { date: d, confidence: 'exact' };
      paymentDateCache.set(p, { sig, time: d.getTime(), confidence: 'exact' });
      return result;
    }
  }

  if (p.dateStr && p.dateStr !== 'Recent' && /\d/.test(p.dateStr)) {
    let fallbackYear: number | undefined;
    if (p.periodLabel) {
      const ym = p.periodLabel.match(/\b(20\d{2})\b/);
      if (ym) fallbackYear = parseInt(ym[1], 10);
    }
    const hasExplicitYear = Boolean(
      (p.createdAt && /\b20\d{2}\b/.test(p.createdAt)) ||
      (p.dateStr && /\b20\d{2}\b/.test(p.dateStr)) ||
      fallbackYear
    );
    if (!hasExplicitYear) {
      // Legacy payment with ambiguous date (e.g. "15 Nov") without explicit year.
      // Tag as 'unknown' so it does not falsely inflate the current month's collection stats.
      const unknownDate = new Date(1970, 0, 1);
      paymentDateCache.set(p, { sig, time: unknownDate.getTime(), confidence: 'unknown' });
      return { date: unknownDate, confidence: 'unknown' };
    }
    const parsed = parseFlexibleDate(p.dateStr, undefined, fallbackYear);
    if (!isNaN(parsed.getTime())) {
      if (fallbackYear && !/\b20\d{2}\b/.test(p.dateStr)) {
        parsed.setFullYear(fallbackYear);
      }
      paymentDateCache.set(p, { sig, time: parsed.getTime(), confidence: 'legacy' });
      return { date: parsed, confidence: 'legacy' };
    }
  }

  if (p.dateStr === 'Today') {
    return { date: new Date(), confidence: 'legacy' };
  }
  if (p.dateStr === 'Yesterday') {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return { date: d, confidence: 'legacy' };
  }

  const unknownDate = new Date(1970, 0, 1);
  paymentDateCache.set(p, { sig, time: unknownDate.getTime(), confidence: 'unknown' });
  return { date: unknownDate, confidence: 'unknown' };
};

export interface BillingAccrualResult {
  updatedMembers: Member[];
  newTransactions: PaymentTransaction[];
}

/**
 * Evaluates recurring billing rollover for all active members.
 * Steps cycle-by-cycle through elapsed billing periods (up to 12 cycles) so multi-month
 * arrears are accurately accrued, and deducts advance credits where available.
 */
export const processRecurringBilling = (
  currentMembers: Member[],
  currentSettings: GymSettings,
  reserveReceiptFn: () => string,
  referenceDate?: Date
): BillingAccrualResult => {
  const now = referenceDate || new Date();
  const todayStr = toLocalISODate(now);
  const currentPeriod = formatMonthYearPeriod(now);
  const currentIsoPeriod = todayStr.slice(0, 7);

  let hasChanges = false;
  const newTxns: PaymentTransaction[] = [];

  const updatedMembers = currentMembers.map((m) => {
    if (m.isArchived) return m;
    if (currentSettings.absentMonthPolicy && m.isAbsent) return m;
    if (!m.nextDueDate || m.nextDueDate > todayStr) return m;
    if (m.lastBilledPeriod === currentPeriod || m.lastBilledPeriod === currentIsoPeriod) return m;

    const basePlanFee =
      typeof m.planFee === 'number' && m.planFee > 0
        ? m.planFee
        : currentSettings.monthlyFee || 500;
    const discount = typeof m.discount === 'number' && m.discount > 0 ? m.discount : 0;
    const planFee = Math.max(0, basePlanFee - discount);
    const durationMonths = resolvePlanDurationMonths(
      m.plan,
      currentSettings,
      m.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(m.joinedDate || m.billingStartDate);
    const preferredDay =
      !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

    // Step forward cycle-by-cycle to count un-waived elapsed billing cycles until current date
    // Cap accrual at 12 cycles (1 year of arrears) to prevent runaway charges on stale anchors
    const MAX_ACCRUAL_CYCLES = 12;
    let cyclesToCharge = 0;
    let cursorDueDate = m.nextDueDate;
    while (cursorDueDate <= todayStr) {
      const parsedCursor = parseFlexibleDate(cursorDueDate);
      const cyclePeriod = !isNaN(parsedCursor.getTime()) ? formatMonthYearPeriod(parsedCursor) : '';
      const cycleIsoPeriod = cursorDueDate.slice(0, 7);

      const isCycleWaived = Boolean(
        m.waivedPeriods &&
        (m.waivedPeriods.includes(cyclePeriod) || m.waivedPeriods.includes(cycleIsoPeriod))
      );

      if (!isCycleWaived) {
        if (cyclesToCharge < MAX_ACCRUAL_CYCLES) {
          cyclesToCharge++;
        }
      }

      const nextCandidate = calculateNextDueDate(
        cursorDueDate,
        durationMonths,
        currentSettings.dueDatePolicy,
        preferredDay
      );
      if (nextCandidate <= cursorDueDate) break;
      cursorDueDate = nextCandidate;
    }

    // If all elapsed cycles were waived, advance the anchor without charging
    if (cyclesToCharge === 0) {
      hasChanges = true;
      return {
        ...m,
        dueAmount: m.dueAmount,
        nextDueDate: cursorDueDate,
        lastBilledPeriod: currentPeriod,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        status: m.dueAmount === 0 ? ('PAID' as const) : m.status,
        dueStatusText: m.dueAmount === 0 ? 'Waived' : m.dueStatusText,
      };
    }

    hasChanges = true;
    const newNextDueDate = cursorDueDate;
    const totalCycleCharge = planFee * cyclesToCharge;
    const advance =
      typeof m.advanceCredit === 'number' && m.advanceCredit > 0 ? m.advanceCredit : 0;

    if (totalCycleCharge === 0) {
      return {
        ...m,
        dueAmount: m.dueAmount,
        nextDueDate: newNextDueDate,
        lastBilledPeriod: currentPeriod,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        status: m.dueAmount > 0 ? m.status : ('PAID' as const),
        dueStatusText:
          m.dueAmount > 0
            ? m.dueStatusText
            : advance > 0
            ? `Advance: ₹${advance}`
            : 'Fees Cleared',
      };
    }

    if (advance >= totalCycleCharge) {
      const remainingAdvance = advance - totalCycleCharge;
      const receiptNumber = reserveReceiptFn();
      const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;

      const historyItem: MemberHistoryItem = {
        id: `${generateUniqueId('H-ADV')}-${m.id}`,
        monthYear: currentPeriod,
        date: fullDateStr,
        status: 'Cleared',
        details: `${formatDate(now)} • Auto-Renewal via Advance Credit (₹${totalCycleCharge})`,
        amount: totalCycleCharge,
        totalFee: totalCycleCharge,
        remainingBalance: 0,
        mode: 'UPI',
        planName: m.plan,
        receiptNumber,
      };

      const autoTxn: PaymentTransaction = {
        id: `${generateUniqueId('TXN-ADV')}-${m.id}`,
        receiptNumber,
        memberId: m.id,
        memberName: m.fullName,
        memberPhone: m.phone,
        memberInitials: m.initials,
        amount: totalCycleCharge,
        totalFee: totalCycleCharge,
        mode: 'UPI',
        subMode: 'Advance Credit',
        planName: m.plan,
        periodLabel: formatShortMonthYear(now),
        dateGroup: 'TODAY',
        dateStr: fullDateStr,
        time: formatTime(now),
        status: 'Completed',
        remainingBalance: 0,
        createdAt: now.toISOString(),
        dateConfidence: 'exact',
        previousNextDueDate: m.nextDueDate,
        previousLastBilledPeriod: m.lastBilledPeriod,
      };
      newTxns.push(autoTxn);

      return {
        ...m,
        dueAmount: 0,
        advanceCredit: remainingAdvance > 0 ? remainingAdvance : undefined,
        status: 'PAID' as const,
        dueStatusText: remainingAdvance > 0 ? `Advance: ₹${remainingAdvance}` : 'Fees Cleared',
        totalPaid: m.totalPaid,
        lastBilledPeriod: currentPeriod,
        nextDueDate: newNextDueDate,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        history: [historyItem, ...pruneSettledPendingHistory(m.history, 0, currentPeriod)],
      };
    } else {
      const effectiveCharge = totalCycleCharge - advance;
      const totalDue = m.dueAmount + effectiveCharge;
      const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;

      const historyItem: MemberHistoryItem = {
        id: `${generateUniqueId('H-ACCRUE')}-${m.id}`,
        monthYear: currentPeriod,
        date: fullDateStr,
        status: 'Pending',
        details: `${formatDate(now)} • Plan Fee Accrued for ${currentPeriod} (₹${totalCycleCharge}${
          advance > 0 ? ` - ₹${advance} Advance Applied` : ''
        })`,
        amount: 0,
        totalFee: totalDue,
        remainingBalance: totalDue,
        mode: 'UPI',
        planName: m.plan,
      };

      return {
        ...m,
        dueAmount: totalDue,
        advanceCredit: undefined,
        status: 'PENDING' as const,
        dueStatusText: `Due ₹${totalDue}`,
        lastBilledPeriod: currentPeriod,
        nextDueDate: newNextDueDate,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        history: [historyItem, ...(m.history || [])],
      };
    }
  });

  return {
    updatedMembers: hasChanges ? updatedMembers : currentMembers,
    newTransactions: newTxns,
  };
};

/**
 * Rewinds an ISO due date by a number of months without month-overflow.
 * `new Date(2026, 2, 31).setMonth(1)` would roll into 3 March; this clamps to
 * 28 Feb instead, matching the clamping used by `calculateNextDueDate`.
 */
export const rewindDueDate = (isoDate: string, months: number): string | undefined => {
  const parsed = parseFlexibleDate(isoDate);
  if (isNaN(parsed.getTime())) return undefined;

  const steps = Math.max(1, months || 1);
  const targetMonthStart = new Date(parsed.getFullYear(), parsed.getMonth() - steps, 1);
  const daysInTargetMonth = new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth() + 1,
    0
  ).getDate();
  const clamped = new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth(),
    Math.min(parsed.getDate(), daysInTargetMonth)
  );
  return toLocalISODate(clamped);
};

/**
 * Removes superseded `Pending` due-accrual slips from member history once a cycle
 * or full balance is settled (keeping refund audit entries intact).
 * Prevents storage bloat when e.g. a due generates on 4 Dec and is paid on 5 Dec.
 */
export const pruneSettledPendingHistory = (
  history: MemberHistoryItem[] | undefined,
  remainingDue: number,
  settledMonthYear?: string
): MemberHistoryItem[] => {
  if (!Array.isArray(history) || history.length === 0) return [];
  const safeRemaining = Math.max(0, Number(remainingDue || 0));

  return history.filter((h) => {
    if (!h || h.status !== 'Pending') return true;
    const isRefundAudit =
      Boolean(h.id?.startsWith('HIS-REF')) || /\(REFUNDED\)/i.test(h.details || '');
    if (isRefundAudit) return true;

    // Fully settled: drop all accrued pending due slips
    if (safeRemaining === 0) {
      return false;
    }

    // Partial payment: drop redundant accrued-fee slip replaced by the new Partial slip
    const isAccrualRow =
      Boolean(h.id?.startsWith('H-ACCRUE')) ||
      (h.amount === 0 && (!settledMonthYear || h.monthYear === settledMonthYear));
    return !isAccrualRow;
  });
};

/**
 * Formats a human-readable validity window (`DD MMM YYYY to DD MMM YYYY`)
 * for a settled billing cycle ending on `nextDueDate` rather than stretching back
 * to the member's original joining date months/years earlier.
 */
export const formatCycleValidityPeriod = (
  nextDueDate?: string,
  durationMonths: number = 1,
  fallbackStartDate?: string
): string | undefined => {
  if (!nextDueDate) return undefined;
  const cycleEnd = parseFlexibleDate(nextDueDate);
  if (isNaN(cycleEnd.getTime())) return undefined;

  const rewoundIso = rewindDueDate(nextDueDate, Math.max(1, durationMonths || 1));
  const cycleStart = rewoundIso
    ? parseFlexibleDate(rewoundIso)
    : fallbackStartDate
    ? parseFlexibleDate(fallbackStartDate)
    : undefined;

  if (!cycleStart || isNaN(cycleStart.getTime())) return undefined;
  return `${formatFullDate(cycleStart)} to ${formatFullDate(cycleEnd)}`;
};

/**
 * Computes the effective total fee shown on a custom payment receipt,
 * honoring recurring plan discounts when settling an un-accrued due-today cycle.
 */
export const computeEffectiveReceiptTotalFee = (
  storedDue: number,
  computedDue: number,
  netPlanCharge: number,
  amountPaid: number
): number => {
  if (storedDue > 0) return storedDue;
  if (computedDue > 0) return netPlanCharge;
  return amountPaid;
};

export interface PaidCycleAdvance {
  nextDueDate: string;
  billedPeriod: string;
}

/**
 * Anchor update for a payment that settles exactly one billing cycle.
 *
 * Advances by ONE cycle rather than looping forward to the first future date: a
 * payment settles the cycle that was outstanding, and any older arrears keep
 * `nextDueDate` in the past so `processRecurringBilling` still bills them on the
 * next launch. Jumping ahead silently gifted every elapsed cycle it stepped over.
 *
 * `billedPeriod` is the period the payment actually covers (the period the previous
 * anchor fell in). It must be stored as `lastBilledPeriod`: stamping the current
 * calendar month there suppresses the accrual of a cycle that has already started.
 */
export const advancePaidCycle = (options: {
  nextDueDate?: string;
  todayIso: string;
  durationMonths: number;
  dueDatePolicy?: string;
  preferredDay?: number;
  currentPeriod: string;
}): PaidCycleAdvance => {
  const { nextDueDate, todayIso, durationMonths, dueDatePolicy, preferredDay, currentPeriod } =
    options;

  const base = nextDueDate && nextDueDate.trim() ? nextDueDate : todayIso;
  const advanced = calculateNextDueDate(base, durationMonths, dueDatePolicy, preferredDay);

  const parsedBase = parseFlexibleDate(base);
  const billedPeriod = isNaN(parsedBase.getTime())
    ? currentPeriod
    : formatMonthYearPeriod(parsedBase);

  return { nextDueDate: advanced, billedPeriod };
};

/**
 * Synchronizes a due-date anchor forward across already-accrued plan arrears before
 * advancing the cycle on payment, excluding any unpaid initial admission fee so
 * admission charges never skip a free monthly cycle.
 */
export const resolveSyncedAnchorForStoredDue = (options: {
  baseAnchor: string;
  storedDue: number;
  netPlanCharge: number;
  admissionStatus?: 'Paid' | 'Waived' | 'Pending';
  admissionFee?: number;
  totalPaid?: number;
  durationMonths: number;
  dueDatePolicy?: string;
  preferredDay: number;
}): string => {
  const {
    baseAnchor,
    storedDue,
    netPlanCharge,
    admissionStatus,
    admissionFee = 0,
    totalPaid = 0,
    durationMonths,
    dueDatePolicy,
    preferredDay,
  } = options;

  if (storedDue <= 0 || netPlanCharge <= 0) return baseAnchor;

  const unpaidAdmission =
    admissionStatus === 'Pending'
      ? Math.max(0, Number(admissionFee || 0) - Math.max(0, Number(totalPaid || 0)))
      : 0;
  const planArrears = Math.max(0, storedDue - unpaidAdmission);
  const cyclesAlreadyInDue = Math.floor(planArrears / netPlanCharge);

  if (cyclesAlreadyInDue <= 1) return baseAnchor;

  let synced = baseAnchor;
  for (let i = 0; i < cyclesAlreadyInDue - 1; i++) {
    synced = calculateNextDueDate(synced, durationMonths, dueDatePolicy, preferredDay);
  }
  return synced;
};

export interface CustomPaymentDuesResult {
  remainingDue: number;
  newAdvance: number;
  newStatus: PaymentStatus;
  dueStatusText: string;
}

/**
 * Computes custom payment resolution: partial, full, and overpayment advances.
 */
export const calculateCustomPaymentDues = (
  memberDueAmount: number,
  amountPaid: number,
  existingAdvance = 0
): CustomPaymentDuesResult => {
  let remainingDue = 0;
  let newAdvance = existingAdvance > 0 ? existingAdvance : 0;

  if (amountPaid > memberDueAmount) {
    const excess = amountPaid - memberDueAmount;
    newAdvance += excess;
    remainingDue = 0;
  } else {
    remainingDue = memberDueAmount - amountPaid;
  }

  const newStatus: PaymentStatus = remainingDue === 0 ? 'PAID' : 'PARTIAL';
  const dueStatusText =
    remainingDue === 0
      ? newAdvance > 0
        ? `Advance: ₹${newAdvance}`
        : 'Fees Cleared'
      : `₹${remainingDue} remaining`;

  return {
    remainingDue,
    newAdvance,
    newStatus,
    dueStatusText,
  };
};

/**
 * Applies a payment refund to a member's financial state.
 * Handles both regular cash/UPI payments and synthetic Advance Credit auto-renewals.
 */
export const resolveAdmissionStatus = (params: {
  currentStatus?: 'Paid' | 'Waived' | 'Pending';
  admissionFee?: number;
  totalPaid?: number;
  remainingDue: number;
  netPlanFee: number;
  preservePaidIfCovered?: boolean;
  joiningDiscount?: number;
  planFee?: number;
}): 'Paid' | 'Waived' | 'Pending' => {
  if (params.currentStatus === 'Waived') return 'Waived';
  const rawAdmissionFee = Math.max(0, Number(params.admissionFee || 0));
  const excessDiscountAbovePlan = Math.max(
    0,
    Math.max(0, Number(params.joiningDiscount || 0)) - Math.max(0, Number(params.planFee || 0))
  );
  const safeAdmissionFee = Math.max(0, rawAdmissionFee - excessDiscountAbovePlan);
  if (safeAdmissionFee === 0) return 'Paid';

  // Preserve legacy/existing 'Paid' status when editing unrelated fields unless admissionFee increased
  if (params.preservePaidIfCovered && params.currentStatus === 'Paid') {
    return 'Paid';
  }

  const safeTotalPaid = Math.max(0, Number(params.totalPaid || 0));
  if (safeTotalPaid < safeAdmissionFee) {
    return 'Pending';
  }

  const safeDue = Math.max(0, Number(params.remainingDue || 0));
  const safeNetPlan = Math.max(0, Number(params.netPlanFee || 0));
  return safeDue === 0 || safeDue <= safeNetPlan ? 'Paid' : 'Pending';
};

/**
 * Resolves live receipt display values so refunded slips (including legacy refunded records)
 * always show the restored post-refund balance across on-screen UI, WhatsApp, and PDF.
 */
export const resolveEffectiveReceipt = (
  receipt: PaymentReceipt,
  matchedTxn?: PaymentTransaction,
  matchedMember?: Member
): {
  isRefunded: boolean;
  effectiveRemainingDue: number;
  effectiveReceipt: PaymentReceipt;
} => {
  const isRefunded = receipt.status === 'Refunded' || matchedTxn?.status === 'Refunded';
  const baseRemainingDue = Math.max(0, receipt.remainingDue || 0);

  if (!isRefunded) {
    return {
      isRefunded: false,
      effectiveRemainingDue: baseRemainingDue,
      effectiveReceipt: { ...receipt, remainingDue: baseRemainingDue },
    };
  }

  const refundHistoryEntry = matchedMember?.history?.find(
    (h) => h.id?.startsWith('HIS-REF') && h.receiptNumber === receipt.receiptNumber
  );

  let effectiveRemainingDue: number;
  if (typeof refundHistoryEntry?.remainingBalance === 'number') {
    effectiveRemainingDue = Math.max(0, refundHistoryEntry.remainingBalance);
  } else if (typeof matchedTxn?.postRefundDue === 'number') {
    effectiveRemainingDue = Math.max(0, matchedTxn.postRefundDue);
  } else if (matchedMember) {
    effectiveRemainingDue = Math.max(0, matchedMember.dueAmount || 0);
  } else if (matchedTxn?.subMode === 'Advance Credit') {
    effectiveRemainingDue = baseRemainingDue;
  } else {
    effectiveRemainingDue = Math.max(baseRemainingDue, baseRemainingDue + Math.max(0, receipt.amount || 0));
  }

  return {
    isRefunded: true,
    effectiveRemainingDue,
    effectiveReceipt: {
      ...receipt,
      remainingDue: effectiveRemainingDue,
      status: 'Refunded',
    },
  };
};

export const applyRefundToMember = (
  m: Member,
  targetTxn: PaymentTransaction,
  reason = 'Payment refunded by admin',
  settings: GymSettings,
  referenceDate?: Date
): Member => {
  const now = referenceDate || new Date();
  const refundTimeStr = now.toISOString();
  const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
  const refundAmount = targetTxn.amount;

  const isAdvanceCreditAutoRenewal = targetTxn.subMode === 'Advance Credit';
  const existingAdvance = Number(m.advanceCredit || 0);

  // If this transaction was a synthetic Advance Credit auto-renewal, no cash was received
  // in this transaction (and totalPaid was not incremented when it was booked), so do not subtract from totalPaid.
  const newTotalPaid = isAdvanceCreditAutoRenewal
    ? Math.max(0, Number(m.totalPaid || 0))
    : Math.max(0, Number(m.totalPaid || 0) - refundAmount);

  const planFee = Number(m.planFee || settings.monthlyFee || 500);
  const discount = typeof m.discount === 'number' && m.discount > 0 ? m.discount : 0;
  const netCharge = Math.max(0, planFee - discount);
  const durationMonths = resolvePlanDurationMonths(
    targetTxn.planName || m.plan,
    settings,
    m.planDurationMonths
  );

  let newAdvance = 0;
  let newDue = m.dueAmount;
  let restoredNextDueDate = m.nextDueDate;
  let restoredLastBilledPeriod = m.lastBilledPeriod;

  if (isAdvanceCreditAutoRenewal) {
    // Cancelling an auto-renewal via advance credit:
    // Restore the consumed prepaid credit back to advanceCredit!
    // Do NOT invent debt in dueAmount.
    newAdvance = existingAdvance + refundAmount;
    newDue = m.dueAmount;

    // Rewind nextDueDate back to the anchor before this auto-renewal
    restoredNextDueDate =
      targetTxn.previousNextDueDate ||
      (m.nextDueDate ? rewindDueDate(m.nextDueDate, durationMonths) : m.nextDueDate) ||
      m.nextDueDate;

    if (targetTxn.previousLastBilledPeriod) {
      restoredLastBilledPeriod = targetTxn.previousLastBilledPeriod;
    } else if (restoredNextDueDate) {
      const parsedRestored = parseFlexibleDate(restoredNextDueDate);
      if (!isNaN(parsedRestored.getTime())) {
        const prevPeriodDate = new Date(
          parsedRestored.getFullYear(),
          parsedRestored.getMonth() - 1,
          1
        );
        restoredLastBilledPeriod = formatMonthYearPeriod(prevPeriodDate);
      }
    }
  } else {
    // Normal cash / UPI transaction refund
    // Check whether this transaction was an advance payment for a FUTURE cycle,
    // or settling an already due / elapsed cycle (using local date to match ISO due dates):
    const txnLocalDate =
      targetTxn.createdAt && !isNaN(new Date(targetTxn.createdAt).getTime())
        ? toLocalISODate(new Date(targetTxn.createdAt))
        : toLocalISODate(now);
    const wasAdvancePayment = Boolean(
      targetTxn.previousNextDueDate && targetTxn.previousNextDueDate > txnLocalDate
    );

    if (wasAdvancePayment) {
      if (existingAdvance >= refundAmount) {
        newAdvance = existingAdvance - refundAmount;
      } else if (netCharge > 0 && m.nextDueDate) {
        const shortfall = refundAmount - existingAdvance;
        const cyclesToRewind = Math.ceil(shortfall / netCharge);
        newAdvance = cyclesToRewind * netCharge - shortfall;

        if (cyclesToRewind > 0) {
          const monthsToRewind = cyclesToRewind * durationMonths;
          const rewoundAnchor = rewindDueDate(m.nextDueDate, monthsToRewind);
          const canRestoreExactPrevAnchor = Boolean(
            cyclesToRewind === 1 &&
              targetTxn.previousNextDueDate &&
              rewoundAnchor &&
              rewoundAnchor.slice(0, 7) === targetTxn.previousNextDueDate.slice(0, 7)
          );
          restoredNextDueDate = canRestoreExactPrevAnchor
            ? targetTxn.previousNextDueDate
            : rewoundAnchor || targetTxn.previousNextDueDate || m.nextDueDate;

          if (restoredNextDueDate) {
            const parsedRestored = parseFlexibleDate(restoredNextDueDate);
            if (!isNaN(parsedRestored.getTime())) {
              const prevPeriodDate = new Date(
                parsedRestored.getFullYear(),
                parsedRestored.getMonth() - 1,
                1
              );
              restoredLastBilledPeriod = formatMonthYearPeriod(prevPeriodDate);
            }
          }
        }
      } else {
        newAdvance = 0;
      }
    } else {
      if (existingAdvance >= refundAmount) {
        newAdvance = existingAdvance - refundAmount;
      } else {
        const remainingRefund = refundAmount - existingAdvance;
        newAdvance = 0;
        newDue = m.dueAmount + remainingRefund;
      }
    }
  }

  // Revert admission status if this refund leaves admission unpaid (Defect 3 fix)
  const restoredAdmissionStatus = resolveAdmissionStatus({
    currentStatus: m.admissionStatus,
    admissionFee: m.admissionFee,
    totalPaid: newTotalPaid,
    remainingDue: newDue,
    netPlanFee: netCharge,
  });

  const newStatus: PaymentStatus =
    newDue > 0
      ? (newTotalPaid > 0 && newDue < netCharge ? 'PARTIAL' : 'PENDING')
      : 'PAID';

  const newDueStatusText =
    newDue > 0
      ? `Due ₹${newDue}`
      : newAdvance > 0
      ? `Advance: ₹${newAdvance}`
      : 'Fees Cleared';

  const refundHistoryItem: MemberHistoryItem = {
    id: generateUniqueId('HIS-REF'),
    monthYear: formatMonthYearPeriod(now),
    date: fullDateStr,
    status: newDue > 0 ? 'Pending' : 'Cleared',
    details: isAdvanceCreditAutoRenewal
      ? `Auto-Renewal Cancelled: ₹${refundAmount} (${targetTxn.receiptNumber}) - Advance Credit Restored`
      : `Payment Refunded: ₹${refundAmount} (${targetTxn.receiptNumber}) - ${reason}`,
    amount: 0,
    totalFee: newDue,
    remainingBalance: newDue,
    planName: targetTxn.planName || m.plan,
    receiptNumber: targetTxn.receiptNumber,
  };

  const updatedHistory = (m.history || []).map((h) => {
    if (h.receiptNumber === targetTxn.receiptNumber) {
      return {
        ...h,
        status: isAdvanceCreditAutoRenewal ? ('Cleared' as const) : ('Pending' as const),
        details: isAdvanceCreditAutoRenewal ? `${h.details} (CANCELLED)` : `${h.details} (REFUNDED)`,
      };
    }
    return h;
  });

  return {
    ...m,
    totalPaid: newTotalPaid,
    dueAmount: newDue,
    nextDueDate: restoredNextDueDate || m.nextDueDate,
    lastBilledPeriod: restoredLastBilledPeriod,
    advanceCredit: newAdvance > 0 ? newAdvance : undefined,
    admissionStatus: restoredAdmissionStatus,
    pausedDueAmount: m.isAbsent ? newDue : m.pausedDueAmount,
    status: newStatus,
    dueStatusText: newDueStatusText,
    updatedAt: refundTimeStr,
    history: [refundHistoryItem, ...updatedHistory],
  };
};

/**
 * Builds a complete, canonical `PaymentReceipt` from a member's payment/accrual history row,
 * ensuring Pending dues never falsely display as SETTLED and matching live transaction metadata.
 */
export const buildReceiptFromHistoryItem = (params: {
  item: MemberHistoryItem;
  member: Member;
  settings: GymSettings;
  payments: PaymentTransaction[];
  validityPeriod?: string;
}): PaymentReceipt => {
  const { item, member, settings, payments, validityPeriod } = params;
  const matchedTxn = item.receiptNumber
    ? payments.find((p) => p.receiptNumber === item.receiptNumber)
    : undefined;

  const inferredMode =
    item.mode ||
    matchedTxn?.mode ||
    ((item.details || '').toLowerCase().includes('cash') ? 'CASH' : 'UPI');

  const isPendingRow = item.status === 'Pending';
  const remainingDue =
    typeof item.remainingBalance === 'number'
      ? Math.max(0, item.remainingBalance)
      : typeof matchedTxn?.remainingBalance === 'number'
      ? Math.max(0, matchedTxn.remainingBalance)
      : isPendingRow
      ? Math.max(0, item.totalFee || item.amount || member.dueAmount || 0)
      : item.status === 'Partial'
      ? Math.max(
          0,
          Math.max(0, (member.planFee || 500) - (member.discount || 0)) - (item.amount || 0)
        )
      : 0;

  const amount = isPendingRow ? 0 : Math.max(0, item.amount || matchedTxn?.amount || 0);
  const totalFee =
    typeof item.totalFee === 'number' && item.totalFee > 0
      ? item.totalFee
      : typeof matchedTxn?.totalFee === 'number' && matchedTxn.totalFee > 0
      ? matchedTxn.totalFee
      : amount + remainingDue || Math.max(0, member.planFee || 500);

  const durationMonths = resolvePlanDurationMonths(
    item.planName || member.plan,
    settings,
    member.planDurationMonths
  );
  const fallbackValidity = formatCycleValidityPeriod(
    member.nextDueDate,
    durationMonths,
    member.billingStartDate || member.joinedDate
  );

  return {
    receiptNumber: item.receiptNumber || matchedTxn?.receiptNumber || `STATEMENT-${member.id}`,
    date: item.date || item.monthYear || '—',
    time: matchedTxn?.time || '',
    memberName: member.fullName,
    phone: member.phone,
    memberId: member.id,
    amount,
    totalFee,
    mode: inferredMode,
    plan: item.planName || member.plan,
    periodLabel: item.monthYear || formatMonthYearPeriod(new Date()),
    validityPeriod: validityPeriod || fallbackValidity,
    gymName: settings.gymName || 'Royal Gym',
    location: settings.gymAddress || settings.location || '',
    remainingDue,
    status: item.status === 'Waived' ? 'Waived' : matchedTxn?.status,
  };
};

/**
 * Preserves a member's existing custom/legacy plan option in Edit Member selectors
 * even if the gym admin removed or renamed that plan in global settings.
 */
export const buildEditablePlanOptions = (
  member: Member | null | undefined,
  plans: GymPlanConfig[],
  settings: GymSettings
): GymPlanConfig[] => {
  if (!member?.plan || plans.some((p) => p.name === member.plan)) {
    return plans;
  }
  const legacyDuration = resolvePlanDurationMonths(
    member.plan,
    settings,
    member.planDurationMonths
  );
  return [
    {
      id: '__legacy_member_plan__',
      name: member.plan,
      durationMonths: legacyDuration,
      fee: member.planFee || 500,
      badge: 'Current',
    },
    ...plans,
  ];
};