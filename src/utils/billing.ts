import {
  Member,
  MemberHistoryItem,
  PaymentTransaction,
  PaymentReceipt,
  ReceiptBreakdownLine,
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
  formatRupees,
  toLocalISODate,
  generateUniqueId,
  getStandardIndian10Digit,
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
 * Resolves a member or plan fee while strictly honoring an explicit `₹0` (free) rate
 * instead of clobbering `0` with `500` via falsy `||` coercion.
 */
export const resolveEffectivePlanFee = (
  planFee: unknown,
  fallbackMonthlyFee?: unknown
): number => {
  if (typeof planFee === 'number' && Number.isFinite(planFee) && planFee >= 0) {
    return planFee;
  }
  if (
    typeof fallbackMonthlyFee === 'number' &&
    Number.isFinite(fallbackMonthlyFee) &&
    fallbackMonthlyFee >= 0
  ) {
    return fallbackMonthlyFee;
  }
  return 500;
};

/**
 * Returns true when a member's billing is currently paused due to absence.
 * A member marked absent with `absentFrom` recorded keeps protection against
 * retroactive accrual/charges if the global toggle is temporarily flipped off
 * until they explicitly resume.
 */
export const isMemberBillingPaused = (
  member: Pick<Member, 'isAbsent' | 'absentFrom'>,
  absentMonthPolicy?: boolean
): boolean => Boolean(member.isAbsent && (absentMonthPolicy || member.absentFrom));

/**
 * Flags payment entries that should prompt confirmation before recording:
 * - any overpayment exceeding `memberDue` when due > 0
 * - any payment exceeding the member's regular `netPlanFee` when due is ₹0 (typo guard)
 */
export const shouldConfirmPaymentAmount = (params: {
  amount: number;
  memberDue: number;
  netPlanFee: number;
}): boolean => {
  const { amount, memberDue, netPlanFee } = params;
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (memberDue > 0) return amount > memberDue;
  return amount > Math.max(0, netPlanFee);
};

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
  const sig = `${todayIso}|${Boolean(settings.absentMonthPolicy)}|${Boolean(member.isArchived)}|${Boolean(member.isAbsent)}|${member.absentFrom || ''}|${member.dueAmount}|${member.planFee}|${member.discount || 0}|${member.advanceCredit || 0}|${member.nextDueDate || ''}|${member.joinedDate || ''}|${member.billingStartDate || ''}|${member.status}|${member.waivedPeriods ? member.waivedPeriods.join(',') : ''}`;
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
  if (isMemberBillingPaused(member, settings.absentMonthPolicy)) {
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
    const parsedJoined = parseFlexibleDate(member.billingStartDate || member.joinedDate || '');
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
      // diffDays < 0: nextDueDate is in future, but member already has dueAmount > 0
      // This means member has an existing unpaid balance that should be shown as due NOW,
      // not as "Due in X days" which would misleadingly suggest they're paid up until then.
      return finish({
        dueStatusText:
          member.status === 'PARTIAL'
            ? `₹${effectiveStoredDue} remaining`
            : `Due ₹${effectiveStoredDue}`,
        status: displayStatus,
        dueAmount: effectiveStoredDue,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      });
    }
  }

  if (diffDays > 0) {
    const netPlanFee = Math.max(0, resolveEffectivePlanFee(member.planFee, settings.monthlyFee) - (member.discount || 0));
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
    const netPlanFee = Math.max(0, resolveEffectivePlanFee(member.planFee, settings.monthlyFee) - (member.discount || 0));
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
  if (isMemberBillingPaused(member, settings.absentMonthPolicy)) return false;
  if (member.dueAmount > 0 || member.status !== 'PAID') return false;

  const netPlanFee = Math.max(0, resolveEffectivePlanFee(member.planFee, settings.monthlyFee) - (member.discount || 0));
  if (netPlanFee > 0 && (member.advanceCredit || 0) >= netPlanFee) {
    return false;
  }

  const daysUntil = getDaysUntilNextDue(member, referenceDate);
  if (daysUntil === null) return false;
  return daysUntil >= 0 && daysUntil <= windowDays;
};

export interface MemberPackBadge {
  countdownBadgeText: string;
  countdownBadgeType: 'active' | 'warning' | 'expired';
  isPaused: boolean;
  diffDays: number;
}

/**
 * Computes the plan-pack badge shown on member detail. A member with an unpaid
 * balance is shown as due now even while the current cycle is still running,
 * instead of a misleading "Due in X Days" countdown.
 */
export const computeMemberPackBadge = (params: {
  dueAmount: number;
  isArchived?: boolean;
  isAbsent?: boolean;
  absentMonthPolicy?: boolean;
  nextDueDate?: string;
  referenceDate?: Date;
}): MemberPackBadge => {
  const now = params.referenceDate || new Date();
  const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const parsedEnd = params.nextDueDate ? parseFlexibleDate(params.nextDueDate) : now;
  const endDate = !isNaN(parsedEnd.getTime()) ? parsedEnd : now;
  const targetZero = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  const diffDays = Math.round((targetZero.getTime() - todayZero.getTime()) / (1000 * 60 * 60 * 24));
  const dueAmount = Math.max(0, Number(params.dueAmount || 0));

  if (params.isArchived) {
    return {
      countdownBadgeText: 'Archived',
      countdownBadgeType: 'warning',
      isPaused: true,
      diffDays,
    };
  }

  if (params.isAbsent && params.absentMonthPolicy) {
    return {
      countdownBadgeText: 'Fee Paused (Absent)',
      countdownBadgeType: 'warning',
      isPaused: true,
      diffDays,
    };
  }

  if (dueAmount > 0) {
    if (diffDays < 0) {
      const overdueDays = Math.abs(diffDays);
      return {
        countdownBadgeText: `Overdue by ${overdueDays} Day${overdueDays > 1 ? 's' : ''}`,
        countdownBadgeType: 'expired',
        isPaused: false,
        diffDays,
      };
    }
    if (diffDays === 0) {
      return {
        countdownBadgeText: 'Due Today',
        countdownBadgeType: 'warning',
        isPaused: false,
        diffDays,
      };
    }
    return {
      countdownBadgeText: `Due ${formatRupees(dueAmount)}`,
      countdownBadgeType: 'warning',
      isPaused: false,
      diffDays,
    };
  }

  if (diffDays > 0) {
    return {
      countdownBadgeText: `${diffDays} Day${diffDays > 1 ? 's' : ''} Left`,
      countdownBadgeType: 'active',
      isPaused: false,
      diffDays,
    };
  }
  if (diffDays === 0) {
    return {
      countdownBadgeText: 'Expires Today',
      countdownBadgeType: 'warning',
      isPaused: false,
      diffDays,
    };
  }
  return {
    countdownBadgeText: 'Cycle Completed',
    countdownBadgeType: 'expired',
    isPaused: false,
    diffDays,
  };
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
    if (isMemberBillingPaused(m, currentSettings.absentMonthPolicy)) return m;
    if (!m.nextDueDate || m.nextDueDate > todayStr) return m;
    if (m.lastBilledPeriod === currentPeriod || m.lastBilledPeriod === currentIsoPeriod) return m;

    const basePlanFee = resolveEffectivePlanFee(m.planFee, currentSettings.monthlyFee);
    const discount = typeof m.discount === 'number' && m.discount > 0 ? m.discount : 0;
    const planFee = Math.max(0, basePlanFee - discount);
    const durationMonths = resolvePlanDurationMonths(
      m.plan,
      currentSettings,
      m.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(m.billingStartDate || m.joinedDate);
    const preferredDay =
      !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

    // Step forward cycle-by-cycle to count un-waived elapsed billing cycles until current date
    // Cap accrual at 12 cycles (1 year of arrears) to prevent runaway charges on stale anchors
    const MAX_ACCRUAL_CYCLES = 12;
    const elapsedCycles: { iso: string; periodLabel: string; monthYearPeriod: string }[] = [];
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
        elapsedCycles.push({
          iso: cursorDueDate,
          periodLabel: !isNaN(parsedCursor.getTime()) ? formatShortMonthYear(parsedCursor) : cursorDueDate,
          monthYearPeriod: cyclePeriod || currentPeriod,
        });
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

    const chargedCycles =
      elapsedCycles.length > MAX_ACCRUAL_CYCLES
        ? elapsedCycles.slice(-MAX_ACCRUAL_CYCLES)
        : elapsedCycles;
    const writtenOffCycles =
      elapsedCycles.length > MAX_ACCRUAL_CYCLES
        ? elapsedCycles.slice(0, elapsedCycles.length - MAX_ACCRUAL_CYCLES)
        : [];
    const cyclesToCharge = chargedCycles.length;
    const skippedCappedCycles = writtenOffCycles.length;
    const lastProcessedPeriod =
      chargedCycles[chargedCycles.length - 1]?.monthYearPeriod ||
      elapsedCycles[elapsedCycles.length - 1]?.monthYearPeriod ||
      currentPeriod;

    // If all elapsed cycles were waived, advance the anchor without charging
    if (cyclesToCharge === 0) {
      hasChanges = true;
      return {
        ...m,
        dueAmount: m.dueAmount,
        nextDueDate: cursorDueDate,
        lastBilledPeriod: lastProcessedPeriod,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        status: m.dueAmount === 0 ? ('PAID' as const) : m.status,
        dueStatusText: m.dueAmount === 0 ? 'Waived' : m.dueStatusText,
      };
    }

    hasChanges = true;
    const newNextDueDate = cursorDueDate;
    const totalCycleCharge = planFee * cyclesToCharge;
    const skippedWriteOffAmount = skippedCappedCycles * planFee;
    const fullNowStr = `${formatDate(now)} ${now.getFullYear()}`;
    const writeOffSpanLabel =
      writtenOffCycles.length > 1
        ? ` (${writtenOffCycles[0].periodLabel} – ${writtenOffCycles[writtenOffCycles.length - 1].periodLabel})`
        : writtenOffCycles.length === 1
        ? ` (${writtenOffCycles[0].periodLabel})`
        : '';
    const writeOffHistoryItem: MemberHistoryItem | null =
      skippedCappedCycles > 0 && skippedWriteOffAmount > 0
        ? {
            id: `${generateUniqueId('H-WRITEOFF')}-${m.id}`,
            monthYear: currentPeriod,
            date: fullNowStr,
            status: 'Waived',
            details: `Arrears cap write-off: ${skippedCappedCycles} older unpaid cycle${
              skippedCappedCycles > 1 ? 's' : ''
            }${writeOffSpanLabel} (₹${skippedWriteOffAmount}) exceeded the ${MAX_ACCRUAL_CYCLES}-cycle accrual cap`,
            amount: 0,
            totalFee: skippedWriteOffAmount,
            remainingBalance: 0,
            planName: m.plan,
          }
        : null;
    const advance =
      typeof m.advanceCredit === 'number' && m.advanceCredit > 0 ? m.advanceCredit : 0;

    if (totalCycleCharge === 0) {
      const priorDue = Math.max(0, Number(m.dueAmount || 0));
      const absorbed = priorDue > 0 && advance > 0 ? Math.min(priorDue, advance) : 0;
      const nextDueAfterAdvance = Math.max(0, priorDue - absorbed);
      const nextAdvance = Math.max(0, advance - absorbed);
      const updatedAdmStatus = resolveAdmissionStatus({
        currentStatus: m.admissionStatus,
        admissionFee: m.admissionFee,
        totalPaid: m.totalPaid,
        remainingDue: nextDueAfterAdvance,
        netPlanFee: planFee,
        preservePaidIfCovered: true,
        joiningDiscount: m.joiningDiscount,
        planFee: basePlanFee,
      });
      return {
        ...m,
        dueAmount: nextDueAfterAdvance,
        advanceCredit: nextAdvance > 0 ? nextAdvance : undefined,
        admissionStatus: updatedAdmStatus,
        nextDueDate: newNextDueDate,
        lastBilledPeriod: lastProcessedPeriod,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        status: nextDueAfterAdvance > 0 ? m.status : ('PAID' as const),
        dueStatusText:
          nextDueAfterAdvance > 0
            ? `Due ₹${nextDueAfterAdvance}`
            : nextAdvance > 0
            ? `Advance: ₹${nextAdvance}`
            : 'Fees Cleared',
      };
    }

    if (advance >= (m.dueAmount || 0) + totalCycleCharge) {
      const priorDueSettled = m.dueAmount > 0 ? m.dueAmount : 0;
      const totalAdvanceConsumed = priorDueSettled + totalCycleCharge;
      const remainingAdvance = advance - totalAdvanceConsumed;
      const receiptNumber = reserveReceiptFn();
      const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
      const updatedAdmStatus = resolveAdmissionStatus({
        currentStatus: m.admissionStatus,
        admissionFee: m.admissionFee,
        totalPaid: m.totalPaid,
        remainingDue: 0,
        netPlanFee: planFee,
        preservePaidIfCovered: true,
        joiningDiscount: m.joiningDiscount,
        planFee: basePlanFee,
      });

      const historyItem: MemberHistoryItem = {
        id: `${generateUniqueId('H-ADV')}-${m.id}`,
        monthYear: currentPeriod,
        date: fullDateStr,
        status: 'Cleared',
        details: `${formatDate(now)} • Auto-Renewal via Advance Credit (₹${totalAdvanceConsumed})`,
        amount: totalAdvanceConsumed,
        totalFee: totalAdvanceConsumed,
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
        amount: totalAdvanceConsumed,
        totalFee: totalAdvanceConsumed,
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
        ...(priorDueSettled > 0 ? { settledPriorDue: priorDueSettled } : {}),
      };
      newTxns.push(autoTxn);

      return {
        ...m,
        dueAmount: 0,
        advanceCredit: remainingAdvance > 0 ? remainingAdvance : undefined,
        admissionStatus: updatedAdmStatus,
        status: 'PAID' as const,
        dueStatusText: remainingAdvance > 0 ? `Advance: ₹${remainingAdvance}` : 'Fees Cleared',
        totalPaid: m.totalPaid,
        lastBilledPeriod: lastProcessedPeriod,
        nextDueDate: newNextDueDate,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        history: [
          historyItem,
          ...(writeOffHistoryItem ? [writeOffHistoryItem] : []),
          ...pruneSettledPendingHistory(m.history, 0, currentPeriod),
        ],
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
        lastBilledPeriod: lastProcessedPeriod,
        nextDueDate: newNextDueDate,
        billingStartDate: m.billingStartDate || todayStr,
        updatedAt: now.toISOString(),
        history: [
          historyItem,
          ...(writeOffHistoryItem ? [writeOffHistoryItem] : []),
          ...(m.history || []),
        ],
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
export const rewindDueDate = (
  isoDate: string,
  months: number,
  preferredDay?: number
): string | undefined => {
  const parsed = parseFlexibleDate(isoDate);
  if (isNaN(parsed.getTime())) return undefined;

  const steps = Math.max(1, months || 1);
  const targetMonthStart = new Date(parsed.getFullYear(), parsed.getMonth() - steps, 1);
  const daysInTargetMonth = new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth() + 1,
    0
  ).getDate();
  const anchorDay =
    typeof preferredDay === 'number' && Number.isFinite(preferredDay) && preferredDay > 0
      ? preferredDay
      : parsed.getDate();
  const clamped = new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth(),
    Math.min(anchorDay, daysInTargetMonth)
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

  const parsedFallbackStart = fallbackStartDate ? parseFlexibleDate(fallbackStartDate) : undefined;
  const preferredDay =
    parsedFallbackStart && !isNaN(parsedFallbackStart.getTime())
      ? parsedFallbackStart.getDate()
      : undefined;
  const rewoundIso = rewindDueDate(
    nextDueDate,
    Math.max(1, durationMonths || 1),
    preferredDay
  );
  const cycleStart = rewoundIso
    ? parseFlexibleDate(rewoundIso)
    : fallbackStartDate
    ? parseFlexibleDate(fallbackStartDate)
    : undefined;

  if (!cycleStart || isNaN(cycleStart.getTime())) return undefined;
  return `${formatFullDate(cycleStart)} to ${formatFullDate(cycleEnd)}`;
};

/**
 * Picks the plan length that applies to a receipt: the plan recorded on the
 * receipt wins over the member's current plan, so an old receipt keeps its old
 * cycle length after the member switches to another plan.
 */
export const resolveReceiptDurationMonths = (params: {
  planName?: string;
  member?: Pick<Member, 'plan' | 'planDurationMonths'>;
  settings?: GymSettings;
}): number => {
  const { planName, member, settings } = params;
  const effectivePlan = (planName || member?.plan || '').trim();
  const matchesMemberPlan =
    !member?.plan || effectivePlan.toLowerCase() === member.plan.trim().toLowerCase();
  return resolvePlanDurationMonths(
    effectivePlan || 'Monthly Plan',
    settings,
    matchesMemberPlan ? member?.planDurationMonths : undefined
  );
};

/**
 * Resolves the validity period printed on a receipt.
 *
 * `nextDueDate` marks the end of the cycle a member is in. A payment record stores
 * `previousNextDueDate` = the anchor before payment, so old receipts never inherit
 * the member's current anchor after later renewals.
 *
 * - Dues already accrued (anchor stepped into the future): the payment keeps the
 *   anchor, so the paid cycle is [anchor - months, anchor].
 * - Advance payment (nothing due): the payment buys the next cycle, so the paid
 *   cycle is [anchor, anchor + months]. This is recognised from the advance marker
 *   or from an anchor that is not in the future on the payment day.
 */
export const resolveReceiptValidityPeriod = (params: {
  member?: Pick<Member, 'nextDueDate' | 'billingStartDate' | 'joinedDate'>;
  matchedTxn?: Pick<PaymentTransaction, 'previousNextDueDate' | 'createdAt' | 'subMode'>;
  durationMonths: number;
  settings?: Pick<GymSettings, 'dueDatePolicy'>;
  isAdvance?: boolean;
  periodLabel?: string;
  isInitialJoining?: boolean;
}): string | undefined => {
  const {
    member,
    matchedTxn,
    durationMonths,
    settings,
    isAdvance,
    periodLabel,
    isInitialJoining,
  } = params;
  const months = Math.max(1, durationMonths || 1);
  const memberStart = member?.billingStartDate || member?.joinedDate;
  const parsedStart = memberStart ? parseFlexibleDate(memberStart) : undefined;
  const validStart = parsedStart && !isNaN(parsedStart.getTime()) ? parsedStart : undefined;
  const parsedJoined = member?.joinedDate ? parseFlexibleDate(member.joinedDate) : undefined;
  const validJoined = parsedJoined && !isNaN(parsedJoined.getTime()) ? parsedJoined : undefined;
  const preferredDay =
    validJoined && validJoined.getDate() > 0
      ? validJoined.getDate()
      : validStart && validStart.getDate() > 0
      ? validStart.getDate()
      : undefined;
  const memberStartIso = validStart ? toLocalISODate(validStart) : undefined;
  const initialStart = validJoined || validStart;
  const initialStartIso = initialStart ? toLocalISODate(initialStart) : undefined;
  const cycleAnchorSource = member?.joinedDate || memberStart;

  const formatForwardCycle = (
    startIso: string,
    startDate: Date,
    dayOverride?: number
  ): string | undefined => {
    const cycleEndIso = calculateNextDueDate(
      startIso,
      months,
      settings?.dueDatePolicy,
      dayOverride || preferredDay || startDate.getDate()
    );
    const cycleEnd = parseFlexibleDate(cycleEndIso);
    if (isNaN(cycleEnd.getTime())) return undefined;
    return `${formatFullDate(startDate)} to ${formatFullDate(cycleEnd)}`;
  };

  const anchorIso = matchedTxn?.previousNextDueDate;
  if (anchorIso) {
    const anchorDate = parseFlexibleDate(anchorIso);
    if (!isNaN(anchorDate.getTime())) {
      const payDate =
        matchedTxn?.createdAt && !isNaN(new Date(matchedTxn.createdAt).getTime())
          ? toLocalISODate(new Date(matchedTxn.createdAt))
          : undefined;
      const isBackdatedStartAnchor = Boolean(
        memberStartIso &&
          anchorIso === memberStartIso &&
          validJoined &&
          memberStartIso !== toLocalISODate(validJoined)
      );
      const anchorAdvanced =
        Boolean(isAdvance) ||
        matchedTxn?.subMode === 'Advance Credit' ||
        Boolean(payDate && anchorIso <= payDate);
      if (!anchorAdvanced) {
        const policyDaySource =
          settings?.dueDatePolicy === '1st of every month'
            ? anchorIso
            : isBackdatedStartAnchor
            ? memberStart
            : cycleAnchorSource;
        return formatCycleValidityPeriod(
          anchorIso,
          months,
          policyDaySource
        );
      }
      const forwardCycle = formatForwardCycle(
        anchorIso,
        anchorDate,
        isBackdatedStartAnchor ? anchorDate.getDate() : undefined
      );
      if (forwardCycle) return forwardCycle;
    }
  }

  // Joining receipt without a transaction anchor: the first cycle starts on the original joining date,
  // never a stepped-forward legacy `billingStartDate`.
  if (isInitialJoining && initialStartIso && initialStart) {
    const joinCycle = formatForwardCycle(initialStartIso, initialStart, initialStart.getDate());
    if (joinCycle) return joinCycle;
  }

  // Legacy monthly receipt without an anchor: use the billing-day cycle of the
  // receipt's own period month instead of the member's current cycle.
  if (months === 1 && preferredDay && periodLabel) {
    const periodDate = parseFlexibleDate(periodLabel);
    if (!isNaN(periodDate.getTime())) {
      const year = periodDate.getFullYear();
      const month = periodDate.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const cycleStartDate = new Date(year, month, Math.min(preferredDay, daysInMonth));
      const legacyCycle = formatForwardCycle(toLocalISODate(cycleStartDate), cycleStartDate);
      if (legacyCycle) return legacyCycle;
    }
  }

  return formatCycleValidityPeriod(member?.nextDueDate, months, cycleAnchorSource);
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

export interface AdmissionDisplayInfo {
  statusText: 'Paid' | 'Waived' | 'Discounted' | 'Free' | 'Pending';
  label: string;
  toneColor: string;
}

/**
 * Resolves a human-accurate admission display label for both new and legacy members.
 * Prevents showing `₹300 (Paid)` when the member joined with admission waived/discounted.
 */
export const resolveAdmissionDisplay = (
  member: Pick<
    Member,
    'admissionFee' | 'admissionStatus' | 'planFee' | 'discount' | 'totalPaid' | 'dueAmount' | 'history'
  >,
  settings?: Pick<GymSettings, 'monthlyFee'>
): AdmissionDisplayInfo => {
  const admFee = Math.max(0, Number(member.admissionFee || 0));
  const planFee = resolveEffectivePlanFee(member.planFee, settings?.monthlyFee ?? 500);

  if (member.admissionStatus === 'Pending') {
    return {
      statusText: 'Pending',
      label: `${formatRupees(admFee)} (Pending)`,
      toneColor: '#DC2626',
    };
  }

  if (member.admissionStatus === 'Waived') {
    return {
      statusText: 'Waived',
      label: admFee > 0 ? `${formatRupees(admFee)} (Waived)` : 'Free (₹0)',
      toneColor: '#64748B',
    };
  }

  if (admFee === 0) {
    return {
      statusText: 'Free',
      label: 'Free (₹0)',
      toneColor: '#64748B',
    };
  }

  const initHistory = Array.isArray(member.history)
    ? member.history.find((h) => /Initial payment/i.test(h.details || ''))
    : undefined;
  const initTotal =
    initHistory && typeof initHistory.totalFee === 'number' && initHistory.totalFee >= 0
      ? initHistory.totalFee
      : undefined;

  if (initTotal !== undefined) {
    if (initTotal <= planFee) {
      return {
        statusText: 'Waived',
        label: `${formatRupees(admFee)} (Waived)`,
        toneColor: '#64748B',
      };
    }
    if (initTotal < planFee + admFee) {
      const paidAdm = Math.max(0, initTotal - planFee);
      const off = admFee - paidAdm;
      return {
        statusText: 'Discounted',
        label: `${formatRupees(paidAdm)} Paid (${formatRupees(off)} Off)`,
        toneColor: '#0066FF',
      };
    }
  } else if (
    (member.discount || 0) >= admFee &&
    (member.totalPaid || 0) <= planFee &&
    (member.dueAmount || 0) === 0
  ) {
    return {
      statusText: 'Waived',
      label: `${formatRupees(admFee)} (Waived)`,
      toneColor: '#64748B',
    };
  }

  return {
    statusText: 'Paid',
    label: `${formatRupees(admFee)} (Paid)`,
    toneColor: '#16A34A',
  };
};

export interface DetailedReceiptBreakdown {
  purposeLabel: string;
  lines: ReceiptBreakdownLine[];
  advanceBalance: number;
}

/**
 * Builds an itemized, plain-language receipt breakdown for thermal slip UI, WhatsApp, and PDF.
 */
export const buildReceiptBreakdown = (params: {
  receipt: PaymentReceipt;
  matchedTxn?: PaymentTransaction;
  matchedMember?: Member;
  settings?: GymSettings;
  isRefunded: boolean;
  effectiveRemainingDue: number;
}): DetailedReceiptBreakdown => {
  const { receipt, matchedTxn, matchedMember, settings, isRefunded, effectiveRemainingDue } = params;
  const amount = Math.max(0, Number(receipt.amount || 0));
  const totalFee =
    typeof receipt.totalFee === 'number' && receipt.totalFee > 0
      ? receipt.totalFee
      : amount + effectiveRemainingDue;

  const matchedHistory = matchedMember?.history?.find(
    (h) =>
      (receipt.receiptNumber && h.receiptNumber === receipt.receiptNumber) ||
      (matchedTxn?.receiptNumber && h.receiptNumber === matchedTxn.receiptNumber)
  );
  const detailsText = matchedHistory?.details || '';
  const isInitialJoining =
    /Initial payment/i.test(detailsText) ||
    Boolean(
      matchedMember &&
        matchedTxn?.previousNextDueDate &&
        matchedMember.billingStartDate &&
        matchedTxn.previousNextDueDate === matchedMember.billingStartDate
    );
  const isAdvanceRenewal =
    receipt.subMode === 'Advance Credit' ||
    matchedTxn?.subMode === 'Advance Credit' ||
    /Auto-Renewal via Advance Credit/i.test(detailsText);
  const isWaived = !isRefunded && (receipt.status === 'Waived' || (amount === 0 && effectiveRemainingDue === 0));
  const isUnpaidPending = !isRefunded && amount === 0 && effectiveRemainingDue > 0;

  const basePlanFee = matchedMember
    ? resolveEffectivePlanFee(matchedMember.planFee, settings?.monthlyFee ?? 500)
    : Math.max(0, totalFee);
  const memberDiscount =
    matchedMember && typeof matchedMember.discount === 'number' && matchedMember.discount > 0
      ? matchedMember.discount
      : 0;
  const netPlanFee = Math.max(0, basePlanFee - memberDiscount);
  const admFee = Math.max(0, Number(matchedMember?.admissionFee || 0));

  const lines: ReceiptBreakdownLine[] = [];
  let purposeLabel = 'Membership Renewal';

  if (isRefunded) {
    purposeLabel = 'Cancelled & Refunded';
  } else if (isWaived) {
    purposeLabel = 'Monthly Fee Waived';
  } else if (isUnpaidPending) {
    purposeLabel = 'Pending Fee Due';
  } else if (isAdvanceRenewal) {
    purposeLabel = 'Auto-Renewal (Advance Credit)';
  } else if (isInitialJoining) {
    if (admFee > 0 && totalFee <= basePlanFee) {
      purposeLabel = 'New Joining (Admission Waived)';
    } else if (admFee > 0) {
      purposeLabel = 'New Joining + Admission';
    } else {
      purposeLabel = 'New Joining Fee';
    }
  } else if (amount > totalFee && totalFee > 0) {
    purposeLabel = 'Renewal + Advance Payment';
  } else if (effectiveRemainingDue > 0 && amount > 0) {
    purposeLabel = 'Partial Fee Payment';
  }

  if (isInitialJoining && matchedMember) {
    lines.push({ label: `Plan Fee (${matchedMember.plan})`, value: formatRupees(basePlanFee) });
    if (admFee > 0) {
      lines.push({ label: 'Admission Fee', value: formatRupees(admFee) });
      const grossJoin = basePlanFee + admFee;
      const discountApplied = Math.max(0, grossJoin - totalFee);
      if (discountApplied > 0) {
        lines.push({
          label: totalFee <= basePlanFee ? 'Admission Discount / Waived' : 'Joining Discount',
          value: `-${formatRupees(discountApplied)}`,
          tone: 'discount',
        });
      }
    } else if (basePlanFee > totalFee) {
      lines.push({
        label: 'Joining Discount',
        value: `-${formatRupees(basePlanFee - totalFee)}`,
        tone: 'discount',
      });
    }
    lines.push({ label: 'Net Payable', value: formatRupees(totalFee), tone: 'bold' });
  } else {
    if (memberDiscount > 0 && basePlanFee > netPlanFee && totalFee === netPlanFee) {
      lines.push({ label: 'Standard Plan Rate', value: formatRupees(basePlanFee) });
      lines.push({
        label: 'Member Discount',
        value: `-${formatRupees(memberDiscount)}`,
        tone: 'discount',
      });
    } else if (netPlanFee > 0 && totalFee > netPlanFee) {
      const priorArrears = totalFee - netPlanFee;
      lines.push({ label: 'Current Cycle Fee', value: formatRupees(netPlanFee) });
      lines.push({ label: 'Previous Pending / Arrears', value: formatRupees(priorArrears) });
    }
    lines.push({
      label: isWaived ? 'Waived Amount' : 'Total Payable',
      value: formatRupees(totalFee),
      tone: 'bold',
    });

    if (!isRefunded && amount > totalFee && totalFee > 0) {
      lines.push({
        label: 'Extra Paid (Advance)',
        value: `+${formatRupees(amount - totalFee)}`,
        tone: 'advance',
      });
    }
  }

  const advanceBalance =
    !isRefunded && matchedMember?.advanceCredit && matchedMember.advanceCredit > 0
      ? matchedMember.advanceCredit
      : 0;

  return {
    purposeLabel,
    lines,
    advanceBalance,
  };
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

  const planFee = resolveEffectivePlanFee(m.planFee, settings.monthlyFee);
  const discount = typeof m.discount === 'number' && m.discount > 0 ? m.discount : 0;
  const netCharge = Math.max(0, planFee - discount);
  const refundRate =
    typeof targetTxn.cycleUnitFee === 'number' &&
    Number.isFinite(targetTxn.cycleUnitFee) &&
    targetTxn.cycleUnitFee >= 0
      ? targetTxn.cycleUnitFee
      : netCharge;
  const parsedAnchorBase = parseFlexibleDate(m.billingStartDate || m.joinedDate);
  const preferredDay =
    settings?.dueDatePolicy === '1st of every month'
      ? 1
      : !isNaN(parsedAnchorBase.getTime()) && parsedAnchorBase.getDate() > 0
      ? parsedAnchorBase.getDate()
      : undefined;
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
    // Restore consumed prepaid credit AND any prior unsettled due it absorbed so
    // debt is never silently converted into free advance credit.
    const restoredPriorDue =
      typeof targetTxn.settledPriorDue === 'number' && targetTxn.settledPriorDue > 0
        ? targetTxn.settledPriorDue
        : 0;
    newAdvance = existingAdvance + refundAmount;
    newDue = m.dueAmount + restoredPriorDue;

    // Rewind nextDueDate back to the anchor before this auto-renewal
    restoredNextDueDate =
      targetTxn.previousNextDueDate ||
      (m.nextDueDate ? rewindDueDate(m.nextDueDate, durationMonths, preferredDay) : m.nextDueDate) ||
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
    const matchedRefundHistory = targetTxn.receiptNumber
      ? (m.history || []).find((h) => h.receiptNumber === targetTxn.receiptNumber)
      : undefined;
    const matchedDetails = matchedRefundHistory?.details || '';
    const hasFutureAnchor = Boolean(
      targetTxn.previousNextDueDate && targetTxn.previousNextDueDate > txnLocalDate
    );
    const looksLikeDueSettlement =
      Boolean((targetTxn.remainingBalance || 0) > 0) ||
      Boolean(
        m.dueAmount > 0 &&
          targetTxn.previousNextDueDate &&
          targetTxn.previousNextDueDate === m.nextDueDate &&
          existingAdvance < refundAmount &&
          !/advance payment/i.test(matchedDetails)
      ) ||
      Boolean(
        /(?:fee settled|partial payment|initial payment|fee cleared|paused fee settled)/i.test(
          matchedDetails
        ) && !/advance payment/i.test(matchedDetails)
      );
    const wasAdvancePayment =
      typeof targetTxn.isAdvancePayment === 'boolean'
        ? Boolean(targetTxn.isAdvancePayment && hasFutureAnchor)
        : Boolean(hasFutureAnchor && !looksLikeDueSettlement);

    if (wasAdvancePayment) {
      if (existingAdvance >= refundAmount) {
        newAdvance = existingAdvance - refundAmount;
      } else if (refundRate > 0 && m.nextDueDate) {
        const shortfall = refundAmount - existingAdvance;
        const cyclesToRewind = Math.ceil(shortfall / refundRate);
        newAdvance = cyclesToRewind * refundRate - shortfall;

        if (cyclesToRewind > 0) {
          const monthsToRewind = cyclesToRewind * durationMonths;
          const rewoundAnchor = rewindDueDate(m.nextDueDate, monthsToRewind, preferredDay);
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
        const shortfall = Math.max(0, refundAmount - existingAdvance);
        newAdvance = 0;
        newDue = m.dueAmount + shortfall;
      }
    } else {
      if (existingAdvance >= refundAmount) {
        newAdvance = existingAdvance - refundAmount;
      } else {
        let remainingRefund = refundAmount - existingAdvance;
        newAdvance = 0;

        // If an overdue/due-date payment also overpaid into extra future cycles beyond txnLocalDate,
        // rewind those un-elapsed future cycles instead of turning future validity into immediate debt.
        if (refundRate > 0 && restoredNextDueDate && remainingRefund >= refundRate) {
          let cyclesRewound = 0;
          let cursor = restoredNextDueDate;
          for (let step = 0; step < 120 && remainingRefund >= refundRate; step++) {
            const candidatePrev = rewindDueDate(cursor, durationMonths, preferredDay);
            if (!candidatePrev || candidatePrev <= txnLocalDate) break;
            if (targetTxn.previousNextDueDate && candidatePrev < targetTxn.previousNextDueDate) {
              break;
            }
            cursor = candidatePrev;
            remainingRefund -= refundRate;
            cyclesRewound++;
          }
          if (cyclesRewound > 0) {
            restoredNextDueDate = cursor;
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

        newDue = m.dueAmount + Math.max(0, remainingRefund);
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
    joiningDiscount: m.joiningDiscount,
    planFee,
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
    if (targetTxn.receiptNumber && h.receiptNumber === targetTxn.receiptNumber) {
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
}): PaymentReceipt => {
  const { item, member, settings, payments } = params;
  const matchedTxn = item.receiptNumber
    ? payments.find((p) => p.receiptNumber === item.receiptNumber)
    : undefined;

  const inferredMode =
    item.mode ||
    matchedTxn?.mode ||
    ((item.details || '').toLowerCase().includes('cash') ? 'CASH' : 'UPI');

  const isRefundedRow =
    /\((?:REFUNDED|CANCELLED)\)/i.test(item.details || '') ||
    matchedTxn?.status === 'Refunded';
  const isPendingRow = item.status === 'Pending' && !isRefundedRow;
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
          Math.max(0, resolveEffectivePlanFee(member.planFee, settings.monthlyFee) - (member.discount || 0)) - (item.amount || 0)
        )
      : 0;

  const amount = isPendingRow ? 0 : Math.max(0, item.amount || matchedTxn?.amount || 0);
  const totalFee =
    typeof item.totalFee === 'number' && item.totalFee > 0
      ? item.totalFee
      : typeof matchedTxn?.totalFee === 'number' && matchedTxn.totalFee > 0
      ? matchedTxn.totalFee
      : amount + remainingDue || Math.max(0, resolveEffectivePlanFee(member.planFee, settings.monthlyFee));

  const durationMonths = resolveReceiptDurationMonths({
    planName: item.planName || matchedTxn?.planName,
    member,
    settings,
  });
  const validityPeriod = resolveReceiptValidityPeriod({
    member,
    matchedTxn,
    durationMonths,
    settings,
    isAdvance:
      /advance payment/i.test(item.details || '') ||
      Boolean(matchedTxn?.isAdvancePayment) ||
      matchedTxn?.subMode === 'Advance Credit',
    periodLabel: item.monthYear,
    isInitialJoining: /initial payment/i.test(item.details || ''),
  });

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
    subMode: matchedTxn?.subMode,
    plan: item.planName || member.plan,
    periodLabel: item.monthYear || formatMonthYearPeriod(new Date()),
    validityPeriod,
    gymName: settings.gymName || 'Royal Gym',
    location: settings.gymAddress || settings.location || '',
    remainingDue,
    status: isRefundedRow
      ? 'Refunded'
      : item.status === 'Waived'
      ? 'Waived'
      : matchedTxn?.status,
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
      fee: resolveEffectivePlanFee(member.planFee, settings.monthlyFee),
      badge: 'Current',
    },
    ...plans,
  ];
};

/**
 * Advances an overdue or due-today `nextDueDate` strictly past `todayIso` cycle-by-cycle,
 * collecting the stepped month-year period labels and the primary settled period.
 */
export const advanceDueDatePastToday = (
  target: Member,
  settings: GymSettings,
  todayIso: string,
  referenceDate?: Date
): {
  nextDueStr: string | undefined;
  steppedPeriods: string[];
  primaryPeriod: string;
} => {
  const durationMonths = resolvePlanDurationMonths(
    target.plan,
    settings,
    target.planDurationMonths
  );
  const parsedBase = parseFlexibleDate(target.billingStartDate || target.joinedDate);
  const preferredDay =
    !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

  const now = referenceDate || new Date();
  const currentPeriod = formatMonthYearPeriod(now);
  const steppedPeriods: string[] = [];
  let nextDueStr = target.nextDueDate;
  let primaryPeriod = currentPeriod;

  if (!nextDueStr || nextDueStr <= todayIso) {
    let cursor = nextDueStr || todayIso;
    while (cursor <= todayIso) {
      const parsedCursor = parseFlexibleDate(cursor);
      if (!isNaN(parsedCursor.getTime())) {
        const p = formatMonthYearPeriod(parsedCursor);
        if (!steppedPeriods.includes(p)) {
          steppedPeriods.push(p);
        }
      }
      const nextCandidate = calculateNextDueDate(
        cursor,
        durationMonths,
        settings.dueDatePolicy,
        preferredDay
      );
      if (nextCandidate <= cursor) break;
      cursor = nextCandidate;
    }
    if (steppedPeriods.length === 0) {
      steppedPeriods.push(currentPeriod);
    }
    primaryPeriod = steppedPeriods[steppedPeriods.length - 1];
    nextDueStr = cursor;
  } else if (nextDueStr) {
    const settledCycleStartIso = rewindDueDate(nextDueStr, durationMonths);
    if (settledCycleStartIso) {
      const parsedCycleStart = parseFlexibleDate(settledCycleStartIso);
      if (!isNaN(parsedCycleStart.getTime())) {
        primaryPeriod = formatMonthYearPeriod(parsedCycleStart);
        steppedPeriods.push(primaryPeriod);
      }
    }
  }

  return { nextDueStr, steppedPeriods, primaryPeriod };
};

/**
 * Applies a monthly fee waiver to a member without touching `admissionStatus`
 * so a Pending registration fee remains Pending. Records one Waived history row
 * per waived cycle with exact per-cycle amounts summing to total waived due.
 */
export const applyWaiveToMember = (
  m: Member,
  reason = 'Fee waived by admin',
  settings: GymSettings,
  referenceDate?: Date
): Member => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const currentPeriod = formatMonthYearPeriod(now);
  const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
  const computed = computeMemberDueStatus(m, settings, now);
  const existingAdvance = Math.max(0, Number(m.advanceCredit || 0));
  const rawOutstanding =
    m.dueAmount > 0 ? m.dueAmount : Math.max(0, computed.dueAmount + existingAdvance);
  const unpaidAdmissionDue =
    m.admissionStatus === 'Pending' && (m.admissionFee || 0) > 0
      ? Math.max(
          0,
          Math.min(
            rawOutstanding,
            Math.max(0, m.admissionFee - Math.max(0, Number(m.totalPaid || 0)))
          )
        )
      : 0;
  const waivableMonthlyCap = Math.max(0, rawOutstanding - unpaidAdmissionDue);
  const advanceAppliedToDue =
    existingAdvance > 0 ? Math.min(existingAdvance, waivableMonthlyCap) : 0;
  const remainingAdvance = Math.max(0, existingAdvance - advanceAppliedToDue);
  const waivedAmount = Math.max(0, waivableMonthlyCap - advanceAppliedToDue);

  const basePlanFee = resolveEffectivePlanFee(m.planFee, settings.monthlyFee);
  const discount = typeof m.discount === 'number' && m.discount > 0 ? m.discount : 0;
  const netPlanFee = Math.max(0, basePlanFee - discount);
  const durationMonths = resolvePlanDurationMonths(m.plan, settings, m.planDurationMonths);

  const { nextDueStr, steppedPeriods: waivedPeriodsToRecord, primaryPeriod: primaryWaivedPeriod } =
    advanceDueDatePastToday(m, settings, todayIso, now);

  let orderedPeriodsNewestFirst: string[] = [...waivedPeriodsToRecord].reverse();
  if (m.nextDueDate && m.nextDueDate > todayIso && netPlanFee > 0 && waivedAmount > netPlanFee) {
    const inferredCount = Math.min(24, Math.max(1, Math.round(waivedAmount / netPlanFee)));
    const rebuilt: string[] = [];
    let anchorCursor = m.nextDueDate;
    for (let i = 0; i < inferredCount; i++) {
      const cycleStart = rewindDueDate(anchorCursor, durationMonths);
      if (!cycleStart) break;
      const parsedStart = parseFlexibleDate(cycleStart);
      if (!isNaN(parsedStart.getTime())) {
        rebuilt.push(formatMonthYearPeriod(parsedStart));
      }
      anchorCursor = cycleStart;
    }
    if (rebuilt.length > 0) {
      orderedPeriodsNewestFirst = rebuilt;
    }
  }

  if (orderedPeriodsNewestFirst.length === 0) {
    orderedPeriodsNewestFirst = [primaryWaivedPeriod];
  }

  // Distribute waivedAmount across each waived cycle newest-first so sum(totalFee) === waivedAmount
  let remainingToAllocate = Math.max(0, waivedAmount);
  const newWaivedRows: MemberHistoryItem[] = orderedPeriodsNewestFirst.map((periodLabel, idx) => {
    const isLast = idx === orderedPeriodsNewestFirst.length - 1;
    let cycleFee: number;
    if (isLast) {
      cycleFee = remainingToAllocate;
    } else if (netPlanFee > 0) {
      cycleFee = Math.min(remainingToAllocate, netPlanFee);
    } else {
      const remainingCount = orderedPeriodsNewestFirst.length - idx;
      cycleFee = Math.round(remainingToAllocate / remainingCount);
    }
    remainingToAllocate = Math.max(0, remainingToAllocate - cycleFee);

    return {
      id: `${generateUniqueId('HIS')}-${idx + 1}`,
      monthYear: periodLabel,
      date: fullDateStr,
      status: 'Waived',
      details: orderedPeriodsNewestFirst.length > 1 ? `${reason} (${periodLabel})` : reason,
      amount: 0,
      totalFee: cycleFee,
      remainingBalance: 0,
      planName: m.plan,
    };
  });

  const updatedWaivedPeriods = Array.from(
    new Set([...(m.waivedPeriods || []), ...waivedPeriodsToRecord, ...orderedPeriodsNewestFirst])
  );

  const remainingStatus: PaymentStatus =
    unpaidAdmissionDue > 0 ? (Number(m.totalPaid || 0) > 0 ? 'PARTIAL' : 'PENDING') : 'PAID';

  return {
    ...m,
    status: remainingStatus,
    dueAmount: unpaidAdmissionDue,
    dueStatusText:
      unpaidAdmissionDue > 0
        ? `Due ₹${unpaidAdmissionDue}`
        : remainingAdvance > 0
        ? `Advance: ₹${remainingAdvance}`
        : 'Waived',
    admissionStatus: m.admissionStatus,
    advanceCredit: remainingAdvance > 0 ? remainingAdvance : undefined,
    pausedDueAmount: m.isAbsent && unpaidAdmissionDue > 0 ? unpaidAdmissionDue : undefined,
    nextDueDate: nextDueStr,
    lastBilledPeriod: orderedPeriodsNewestFirst[0] || primaryWaivedPeriod,
    waivedPeriods: updatedWaivedPeriods,
    updatedAt: now.toISOString(),
    history: [
      ...newWaivedRows,
      ...pruneSettledPendingHistory(m.history, unpaidAdmissionDue, currentPeriod),
    ],
  };
};

/**
 * Silently clears an accidental monthly due without fabricating a waiver or erasing
 * an unpaid Pending admission balance or leaving stale advance/paused debt.
 */
export const applyWipeDueToMember = (
  m: Member,
  settings: GymSettings,
  referenceDate?: Date
): Member => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const computed = computeMemberDueStatus(m, settings, now);
  const existingAdvance = Math.max(0, Number(m.advanceCredit || 0));
  const rawOutstanding =
    m.dueAmount > 0 ? m.dueAmount : Math.max(0, computed.dueAmount + existingAdvance);
  const unpaidAdmissionDue =
    m.admissionStatus === 'Pending' && (m.admissionFee || 0) > 0
      ? Math.max(
          0,
          Math.min(
            rawOutstanding,
            Math.max(0, m.admissionFee - Math.max(0, Number(m.totalPaid || 0)))
          )
        )
      : 0;
  const waivableMonthlyCap = Math.max(0, rawOutstanding - unpaidAdmissionDue);
  const advanceAppliedToDue =
    existingAdvance > 0 ? Math.min(existingAdvance, waivableMonthlyCap) : 0;
  const remainingAdvance = Math.max(0, existingAdvance - advanceAppliedToDue);

  const { nextDueStr, primaryPeriod: primaryWaivedPeriod } = advanceDueDatePastToday(
    m,
    settings,
    todayIso,
    now
  );

  const cleanedHistory = pruneSettledPendingHistory(m.history, unpaidAdmissionDue);
  const remainingStatus: PaymentStatus =
    unpaidAdmissionDue > 0 ? (Number(m.totalPaid || 0) > 0 ? 'PARTIAL' : 'PENDING') : 'PAID';

  return {
    ...m,
    status: remainingStatus,
    dueAmount: unpaidAdmissionDue,
    dueStatusText:
      unpaidAdmissionDue > 0
        ? `Due ₹${unpaidAdmissionDue}`
        : remainingAdvance > 0
        ? `Advance: ₹${remainingAdvance}`
        : 'Fees Cleared',
    admissionStatus: m.admissionStatus,
    advanceCredit: remainingAdvance > 0 ? remainingAdvance : undefined,
    pausedDueAmount: m.isAbsent && unpaidAdmissionDue > 0 ? unpaidAdmissionDue : undefined,
    nextDueDate: nextDueStr,
    lastBilledPeriod: primaryWaivedPeriod,
    history: cleanedHistory,
    updatedAt: now.toISOString(),
  };
};

/**
 * Restores an archived member without back-billing the months spent archived.
 * When the due-date anchor is already elapsed, it is stepped forward to the first
 * future cycle and `lastBilledPeriod` marks the settled cycle, so
 * `processRecurringBilling` charges nothing for the archived gap.
 */
export const restoreArchivedMember = (
  m: Member,
  settings: GymSettings,
  referenceDate?: Date
): Member => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const hasElapsedAnchor = !m.nextDueDate || m.nextDueDate <= todayIso;

  if (!hasElapsedAnchor) {
    return { ...m, isArchived: false, updatedAt: now.toISOString() };
  }

  const { nextDueStr, primaryPeriod } = advanceDueDatePastToday(m, settings, todayIso, now);
  const dueAmount = Math.max(0, Number(m.dueAmount || 0));

  return {
    ...m,
    isArchived: false,
    dueAmount,
    nextDueDate: nextDueStr,
    lastBilledPeriod: primaryPeriod,
    status: dueAmount > 0 ? m.status : 'PAID',
    dueStatusText:
      dueAmount > 0
        ? m.dueStatusText
        : m.advanceCredit && m.advanceCredit > 0
        ? `Advance: ₹${m.advanceCredit}`
        : 'Fees Cleared',
    updatedAt: now.toISOString(),
  };
};

/**
 * Generates accurate, simulation-backed refund dialog copy matching the exact outcome
 * of `applyRefundToMember` (validity rewind vs partial advance clear vs due increase).
 */
export const buildRefundConfirmationContent = (
  receipt: PaymentReceipt,
  matchedTxn?: PaymentTransaction,
  matchedMember?: Member,
  settings?: GymSettings,
  referenceDate?: Date
): {
  confirmTitle: string;
  confirmMessage: string;
  confirmText: string;
  doneTitle: string;
  doneMessage: string;
} => {
  if (matchedTxn?.subMode === 'Advance Credit') {
    return {
      confirmTitle: 'Cancel Advance Settlement?',
      confirmMessage: `This receipt was settled using prepaid advance credit. Cancelling it will restore ₹${receipt.amount} back to ${receipt.memberName}'s advance credit balance and rewind their membership validity.`,
      confirmText: 'Yes, Cancel Settlement',
      doneTitle: 'Settlement Cancelled',
      doneMessage: `Receipt #${receipt.receiptNumber} has been cancelled. ₹${receipt.amount} advance credit restored.`,
    };
  }

  if (matchedMember && matchedTxn && settings) {
    const preview = applyRefundToMember(
      matchedMember,
      matchedTxn,
      'Refund preview',
      settings,
      referenceDate
    );
    const prevDue = Math.max(0, Number(matchedMember.dueAmount || 0));
    const nextDue = Math.max(0, Number(preview.dueAmount || 0));
    const dueIncrease = Math.max(0, nextDue - prevDue);
    const rewoundValidity = Boolean(
      preview.nextDueDate &&
        matchedMember.nextDueDate &&
        preview.nextDueDate < matchedMember.nextDueDate
    );
    const prevAdv = Math.max(0, Number(matchedMember.advanceCredit || 0));
    const nextAdv = Math.max(0, Number(preview.advanceCredit || 0));
    const advDiff = Math.max(0, nextAdv - prevAdv);

    if (dueIncrease === 0) {
      const effects: string[] = [];
      if (rewoundValidity && preview.nextDueDate) {
        effects.push(`rewind membership validity to ${preview.nextDueDate}`);
      }
      if (prevAdv > nextAdv) {
        effects.push(
          nextAdv > 0
            ? `reduce advance credit to ₹${nextAdv}`
            : `clear ₹${prevAdv} unused advance credit`
        );
      } else if (advDiff > 0) {
        effects.push(`restore ₹${advDiff} advance credit`);
      }
      const effectText =
        effects.length > 0
          ? effects.join(' and ')
          : 'rewind the prepaid cycle without increasing dues';

      return {
        confirmTitle: 'Refund & Cancel Payment?',
        confirmMessage: `Are you sure you want to refund ₹${receipt.amount} for ${receipt.memberName}? This receipt will be cancelled and will ${effectText} (no due added).`,
        confirmText: 'Yes, Refund Payment',
        doneTitle: 'Payment Refunded',
        doneMessage: `Receipt #${receipt.receiptNumber} has been refunded and cancelled. ${
          rewoundValidity && preview.nextDueDate
            ? `Membership validity rewound to ${preview.nextDueDate}.`
            : 'Prepaid advance balance updated.'
        }`,
      };
    }

    if (dueIncrease < receipt.amount && rewoundValidity && preview.nextDueDate) {
      return {
        confirmTitle: 'Refund & Cancel Payment?',
        confirmMessage: `Are you sure you want to refund ₹${receipt.amount} for ${receipt.memberName}? This receipt will be cancelled, ₹${dueIncrease} will be added back to their due balance, and prepaid validity will rewind to ${preview.nextDueDate}.`,
        confirmText: 'Yes, Refund Payment',
        doneTitle: 'Payment Refunded',
        doneMessage: `Receipt #${receipt.receiptNumber} has been refunded and cancelled. Due balance updated by ₹${dueIncrease} and validity rewound to ${preview.nextDueDate}.`,
      };
    }

    return {
      confirmTitle: 'Refund & Cancel Payment?',
      confirmMessage: `Are you sure you want to refund ₹${receipt.amount} for ${receipt.memberName}? This receipt will be cancelled and their due balance will increase by ₹${dueIncrease}.`,
      confirmText: 'Yes, Refund Payment',
      doneTitle: 'Payment Refunded',
      doneMessage: `Receipt #${receipt.receiptNumber} has been refunded and cancelled. Member due balance has been restored.`,
    };
  }

  return {
    confirmTitle: 'Refund & Cancel Payment?',
    confirmMessage: `Are you sure you want to refund ₹${receipt.amount} for ${receipt.memberName}? This receipt will be cancelled and their account balance will be updated accordingly.`,
    confirmText: 'Yes, Refund Payment',
    doneTitle: 'Payment Refunded',
    doneMessage: `Receipt #${receipt.receiptNumber} has been refunded and cancelled. Account balance updated.`,
  };
};

/**
 * Returns milliseconds remaining until 00:00:01 the next local calendar day.
 * Clamped cleanly (>= 1000ms) for safe recursive midnight rollover timers.
 */
export const computeMsUntilNextLocalMidnight = (now: Date = new Date()): number => {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    1,
    0
  );
  return Math.max(1000, nextMidnight.getTime() - now.getTime());
};

/**
 * Finds a member sharing the canonical 10-digit Indian phone number (M5).
 * Defaults to checking active members only; pass `includeArchived: true` to also warn on archived records.
 */
/**
 * Returns active members for payment selection, while preserving a pre-selected
 * archived member (opened from archived member detail) so the payment form never
 * falls back to the first active member and records money against the wrong person.
 */
export const getSelectablePaymentMembers = (
  members: Member[],
  preSelectedMemberId?: string
): Member[] => {
  const active = members.filter((m) => !m.isArchived);
  if (!preSelectedMemberId) return active;
  const preselected = members.find((m) => m.id === preSelectedMemberId);
  if (preselected && preselected.isArchived) {
    return [preselected, ...active];
  }
  return active;
};

export const findDuplicatePhoneMember = (
  members: Member[],
  rawPhone: string | undefined | null,
  excludeMemberId?: string,
  options?: { includeArchived?: boolean }
): Member | undefined => {
  const canonical = rawPhone ? getStandardIndian10Digit(rawPhone.trim()) : '';
  if (!canonical) return undefined;
  const includeArchived = Boolean(options?.includeArchived);
  return members.find((m) => {
    if (excludeMemberId && m.id === excludeMemberId) return false;
    if (!includeArchived && m.isArchived) return false;
    if (!m.phone) return false;
    return getStandardIndian10Digit(m.phone) === canonical;
  });
};

/**
 * Computes member edits fairly:
 * - H3: never grants or removes paid cycles when changing duration on a PAID member (`dueAmount === 0`).
 * - M2: reprices all accrued unpaid cycles proportionally when monthly fee changes,
 *   and converts excess partial payments to `advanceCredit` instead of swallowing credit.
 */
export const computeMemberEditUpdate = (
  target: Member,
  updates: {
    fullName: string;
    phone: string;
    plan: string;
    planFee: number;
    planDurationMonths?: number;
    admissionFee?: number;
    discount?: number;
  },
  settings: GymSettings,
  referenceDate?: Date
): Member => {
  const now = referenceDate || new Date();
  const trimmedName = updates.fullName.trim();
  const initials =
    trimmedName
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'RG';

  const cleanedPhone = updates.phone ? getStandardIndian10Digit(updates.phone.trim()) : '';
  const safePlanFee =
    typeof updates.planFee === 'number' && Number.isFinite(updates.planFee)
      ? Math.max(0, Math.round(updates.planFee))
      : resolveEffectivePlanFee(target.planFee, settings.monthlyFee);
  const safeRawDiscount =
    typeof updates.discount === 'number' && Number.isFinite(updates.discount)
      ? Math.max(0, Math.round(updates.discount))
      : 0;
  const oldDuration = resolvePlanDurationMonths(
    target.plan,
    settings,
    target.planDurationMonths
  );
  const samePlanName =
    updates.plan.trim().toLowerCase() === (target.plan || '').trim().toLowerCase();
  const newDuration =
    updates.planDurationMonths ||
    resolvePlanDurationMonths(updates.plan, settings, samePlanName ? oldDuration : undefined);
  const clampedDiscount = Math.max(
    0,
    Math.min(safePlanFee > 0 ? safePlanFee - 1 : 0, safeRawDiscount)
  );

  const oldNet = Math.max(
    0,
    resolveEffectivePlanFee(target.planFee, settings.monthlyFee) - (target.discount || 0)
  );
  const newNet = Math.max(0, safePlanFee - clampedDiscount);
  const effectiveAdmissionFee =
    typeof updates.admissionFee === 'number' && Number.isFinite(updates.admissionFee)
      ? Math.max(0, Math.round(updates.admissionFee))
      : target.admissionFee;
  const planFeeDiff = newNet - oldNet;
  let admissionDiff = 0;
  if (
    typeof updates.admissionFee === 'number' &&
    Number.isFinite(updates.admissionFee) &&
    target.admissionStatus === 'Pending'
  ) {
    admissionDiff = effectiveAdmissionFee - (target.admissionFee || 0);
  }
  const extraPaidAdmissionCharge =
    typeof updates.admissionFee === 'number' &&
    Number.isFinite(updates.admissionFee) &&
    target.admissionStatus === 'Paid' &&
    effectiveAdmissionFee > (target.admissionFee || 0)
      ? effectiveAdmissionFee - (target.admissionFee || 0)
      : 0;

  let newDue = Math.max(0, Number(target.dueAmount || 0));
  let newAdvance = Math.max(0, Number(target.advanceCredit || 0));

  if (target.dueAmount > 0) {
    const unpaidAdmissionOld =
      target.admissionStatus === 'Pending' && (target.admissionFee || 0) > 0
        ? Math.max(
            0,
            Math.min(
              target.dueAmount,
              Math.max(0, (target.admissionFee || 0) - Math.max(0, Number(target.totalPaid || 0)))
            )
          )
        : 0;
    const monthlyDuePart = Math.max(0, target.dueAmount - unpaidAdmissionOld);

    let adjustedMonthlyDue: number;
    if (
      monthlyDuePart > 0 &&
      (target.status === 'PARTIAL' || monthlyDuePart < oldNet)
    ) {
      const rawPartialNext = monthlyDuePart + planFeeDiff;
      if (rawPartialNext < 0) {
        newAdvance += Math.abs(rawPartialNext);
        adjustedMonthlyDue = 0;
      } else {
        adjustedMonthlyDue = rawPartialNext;
      }
    } else if (newDuration === oldDuration && monthlyDuePart >= oldNet && oldNet > 0) {
      const unpaidCycles = Math.max(1, Math.round(monthlyDuePart / oldNet));
      adjustedMonthlyDue = Math.max(0, monthlyDuePart + planFeeDiff * unpaidCycles);
    } else {
      adjustedMonthlyDue = Math.max(0, monthlyDuePart + planFeeDiff);
    }

    const adjustedAdmissionDue = Math.max(0, unpaidAdmissionOld + admissionDiff);
    newDue = adjustedMonthlyDue + adjustedAdmissionDue;
  }

  if (extraPaidAdmissionCharge > 0) {
    newDue += extraPaidAdmissionCharge;
  }

  const oldFullCycle =
    oldNet + (target.admissionStatus === 'Pending' ? (target.admissionFee || 0) : 0);
  const newFullCycle =
    newNet + (target.admissionStatus === 'Pending' ? (effectiveAdmissionFee || 0) : 0);
  const wasTruePartial =
    target.status === 'PARTIAL' && target.dueAmount > 0 && target.dueAmount < oldFullCycle;
  const newStatus = (
    newDue > 0
      ? wasTruePartial && newDue < newFullCycle
        ? 'PARTIAL'
        : 'PENDING'
      : 'PAID'
  ) as PaymentStatus;
  const newDueStatusText =
    newDue > 0
      ? `Due ₹${newDue}`
      : newAdvance > 0
      ? `Advance: ₹${newAdvance}`
      : 'Fees Cleared';

  // H3: Never extend or shorten a settled PAID cycle for free when changing plan duration
  let updatedNextDueDate = target.nextDueDate;
  if (newDuration !== oldDuration && target.nextDueDate && target.dueAmount > 0 && newDue > 0) {
    const parsedBase = parseFlexibleDate(target.billingStartDate || target.joinedDate);
    const preferredDay =
      settings?.dueDatePolicy === '1st of every month'
        ? 1
        : !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0
        ? parsedBase.getDate()
        : 1;
    const cycleStart = rewindDueDate(target.nextDueDate, oldDuration, preferredDay);
    if (cycleStart) {
      updatedNextDueDate = calculateNextDueDate(
        cycleStart,
        newDuration,
        settings.dueDatePolicy,
        preferredDay
      );
    }
  }

  const admissionFeeIncreased = extraPaidAdmissionCharge > 0;
  const newAdmissionStatus =
    admissionFeeIncreased && newDue > 0
      ? ('Pending' as const)
      : resolveAdmissionStatus({
          currentStatus: target.admissionStatus,
          admissionFee: effectiveAdmissionFee,
          totalPaid: target.totalPaid,
          remainingDue: newDue,
          netPlanFee: newNet,
          preservePaidIfCovered: true,
          joiningDiscount: target.joiningDiscount,
          planFee: safePlanFee,
        });

  const updatedHistory =
    newDue === 0 && target.dueAmount > 0
      ? pruneSettledPendingHistory(target.history, 0)
      : target.dueAmount > 0 && newDue !== target.dueAmount && Array.isArray(target.history)
      ? target.history.map((h) => {
          if (
            h.status === 'Pending' &&
            h.id?.startsWith('H-ACCRUE') &&
            (h.totalFee === target.dueAmount || h.remainingBalance === target.dueAmount)
          ) {
            return {
              ...h,
              totalFee: newDue,
              remainingBalance: newDue,
              details: (h.details || '').replace(`₹${target.dueAmount}`, `₹${newDue}`),
            };
          }
          return h;
        })
      : target.history;

  return {
    ...target,
    fullName: trimmedName,
    phone: cleanedPhone,
    initials,
    plan: updates.plan,
    planFee: safePlanFee,
    planDurationMonths: newDuration,
    admissionFee: effectiveAdmissionFee,
    admissionStatus: newAdmissionStatus,
    discount: clampedDiscount,
    discountExplicit: clampedDiscount > 0 ? true : undefined,
    nextDueDate: updatedNextDueDate,
    dueAmount: newDue,
    advanceCredit: newAdvance > 0 ? newAdvance : undefined,
    pausedDueAmount: target.isAbsent ? newDue : target.pausedDueAmount,
    status: newStatus,
    dueStatusText: target.isAbsent ? 'Absent (Fee Paused by Policy)' : newDueStatusText,
    history: updatedHistory,
    updatedAt: now.toISOString(),
  };
};

/**
 * Toggles member absence safely:
 * - H4: short absences (< 7 days) restore without granting a free full-month cycle extension.
 * - H5: resuming never lowers live accrued due below pausedDueAmount.
 */
export const applyToggleMemberAbsent = (
  m: Member,
  settings: GymSettings,
  referenceDate?: Date
): Member => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const isGoingAbsent = !m.isAbsent;

  if (isGoingAbsent) {
    const liveDue =
      m.dueAmount > 0
        ? m.dueAmount
        : computeMemberDueStatus({ ...m, isAbsent: false }, settings, now).dueAmount;
    return {
      ...m,
      isAbsent: true,
      absentFrom: todayIso,
      absentUntil: undefined,
      pausedDueAmount: liveDue,
      dueStatusText: 'Absent (Fee Paused by Policy)',
      updatedAt: now.toISOString(),
    };
  }

  const restoredDue =
    typeof m.pausedDueAmount === 'number'
      ? Math.max(m.pausedDueAmount, Number(m.dueAmount || 0))
      : m.dueAmount;

  let absentDays = 999;
  if (m.absentFrom) {
    const parsedFrom = parseFlexibleDate(m.absentFrom);
    if (!isNaN(parsedFrom.getTime())) {
      const fromMidnight = new Date(
        parsedFrom.getFullYear(),
        parsedFrom.getMonth(),
        parsedFrom.getDate()
      );
      const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      absentDays = Math.max(
        0,
        Math.round((todayMidnight.getTime() - fromMidnight.getTime()) / (1000 * 60 * 60 * 24))
      );
    }
  }

  let resumedNextDue = m.nextDueDate;
  const durationMonths = resolvePlanDurationMonths(m.plan, settings, m.planDurationMonths);
  const parsedBase = parseFlexibleDate(m.billingStartDate || m.joinedDate);
  const preferredDay =
    !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

  // Only advance elapsed anchor past today if absence lasted at least 7 days (prevents gifting 30 free days for 2-day pause)
  if ((!resumedNextDue || resumedNextDue <= todayIso) && absentDays >= 7) {
    resumedNextDue = calculateNextDueDate(
      todayIso,
      durationMonths,
      settings.dueDatePolicy,
      preferredDay
    );
  }

  const currentPeriod = formatMonthYearPeriod(now);

  return {
    ...m,
    isAbsent: false,
    absentFrom: undefined,
    absentUntil: todayIso,
    dueAmount: restoredDue,
    pausedDueAmount: undefined,
    billingStartDate: m.billingStartDate || todayIso,
    lastBilledPeriod: absentDays >= 7 ? currentPeriod : m.lastBilledPeriod,
    nextDueDate: resumedNextDue,
    status: restoredDue > 0 ? ('PENDING' as const) : ('PAID' as const),
    dueStatusText:
      restoredDue > 0
        ? `Due ₹${restoredDue}`
        : m.advanceCredit && m.advanceCredit > 0
        ? `Advance: ₹${m.advanceCredit}`
        : 'Fees Cleared',
    updatedAt: now.toISOString(),
  };
};

/**
 * Un-archives without overwriting interim financial updates (M6).
 */
export const applyUndoArchiveMember = (members: Member[], archivedSnapshot: Member): Member[] => {
  const existingIdx = members.findIndex((m) => m.id === archivedSnapshot.id);
  if (existingIdx !== -1) {
    return members.map((m) =>
      m.id === archivedSnapshot.id ? { ...m, isArchived: false } : m
    );
  }
  return [{ ...archivedSnapshot, isArchived: false }, ...members];
};

/**
 * Computes initial `nextDueDate` and `lastBilledPeriod` when enrolling a member,
 * supporting backdated offline-paid existing members via `paidUpToToday` (H8).
 */
export const computeInitialJoinSchedule = (params: {
  effectiveJoinIso: string;
  durationMonths: number;
  dueDatePolicy: string;
  preferredDay: number;
  paidUpToToday?: boolean;
  referenceDate?: Date;
}): { nextDueDate: string; lastBilledPeriod: string; skipBackdateAccrual: boolean } => {
  const now = params.referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const parsedJoin = parseFlexibleDate(params.effectiveJoinIso);
  let nextDue = calculateNextDueDate(
    params.effectiveJoinIso,
    params.durationMonths,
    params.dueDatePolicy,
    params.preferredDay
  );
  let lastBilledPeriod = !isNaN(parsedJoin.getTime())
    ? formatMonthYearPeriod(parsedJoin)
    : formatMonthYearPeriod(now);

  if (params.paidUpToToday && params.effectiveJoinIso < todayIso) {
    // Backdated join paid on a later day: the paid month must run one full cycle
    // from the payment day, so the next due date is a full cycle after today.
    const paymentDay = now.getDate();
    const anchoredNextDue = calculateNextDueDate(
      todayIso,
      params.durationMonths,
      params.dueDatePolicy,
      paymentDay
    );
    return {
      nextDueDate: anchoredNextDue,
      lastBilledPeriod: formatMonthYearPeriod(now),
      skipBackdateAccrual: true,
    };
  }

  return { nextDueDate: nextDue, lastBilledPeriod, skipBackdateAccrual: false };
};

export interface PendingBillingCycle {
  id: string;
  periodLabel: string;
  shortPeriodLabel: string;
  isoMonth: string;
  startIso: string;
  endIso: string;
  spanLabel: string;
  amount: number;
  isPast: boolean;
}

export interface PendingBillingBreakdown {
  cycles: PendingBillingCycle[];
  unpaidAdmissionDue: number;
  totalDue: number;
  netPlanFee: number;
}

/**
 * Resolves the date through which an unpaid member's previous paid membership was actually valid.
 * Prevents accrued-due members (whose `nextDueDate` has already stepped forward into next month)
 * from appearing to have an active running plan until next month.
 * Returns `null` when the member has never paid anything (`totalPaid <= 0`).
 */
export const resolveLastPaidCycleEndIso = (
  member: Member,
  settings: GymSettings,
  referenceDate?: Date
): string | null => {
  const due = Math.max(0, Number(member.dueAmount || 0));
  if (due <= 0 || !member.nextDueDate) return member.nextDueDate || null;
  if (Number(member.totalPaid || 0) <= 0) return null;

  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  if (member.nextDueDate <= todayIso) {
    return member.nextDueDate;
  }

  const basePlanFee = resolveEffectivePlanFee(member.planFee, settings.monthlyFee);
  const discount = typeof member.discount === 'number' && member.discount > 0 ? member.discount : 0;
  const netPlanFee = Math.max(0, basePlanFee - discount);
  const unpaidAdmissionDue =
    member.admissionStatus === 'Pending' && (member.admissionFee || 0) > 0
      ? Math.max(
          0,
          Math.min(due, Math.max(0, member.admissionFee - Math.max(0, Number(member.totalPaid || 0))))
        )
      : 0;
  const planDue = Math.max(0, due - unpaidAdmissionDue);
  if (planDue <= 0) {
    return member.nextDueDate;
  }

  const unpaidCycles = netPlanFee > 0 ? Math.max(1, Math.ceil(planDue / netPlanFee)) : 1;
  const durationMonths = resolvePlanDurationMonths(
    member.plan,
    settings,
    member.planDurationMonths
  );
  const parsedJoined = parseFlexibleDate(member.joinedDate || member.billingStartDate || '');
  const parsedStart = parseFlexibleDate(member.billingStartDate || member.joinedDate || '');
  const preferredDay =
    settings?.dueDatePolicy === '1st of every month'
      ? 1
      : !isNaN(parsedJoined.getTime()) && parsedJoined.getDate() > 0
      ? parsedJoined.getDate()
      : !isNaN(parsedStart.getTime()) && parsedStart.getDate() > 0
      ? parsedStart.getDate()
      : undefined;

  let cursor = member.nextDueDate;
  let unwaivedStepped = 0;
  for (let step = 0; step < 36 && unwaivedStepped < unpaidCycles; step++) {
    const prev = rewindDueDate(cursor, durationMonths, preferredDay);
    if (!prev) break;
    cursor = prev;
    const parsedPrev = parseFlexibleDate(prev);
    const prevPeriod = !isNaN(parsedPrev.getTime()) ? formatMonthYearPeriod(parsedPrev) : '';
    const prevIsoMonth = prev.slice(0, 7);
    const isWaived = Boolean(
      member.waivedPeriods &&
        (member.waivedPeriods.includes(prevPeriod) || member.waivedPeriods.includes(prevIsoMonth))
    );
    if (!isWaived) {
      unwaivedStepped++;
    }
  }
  return cursor;
};

/**
 * Derives an ordered breakdown (oldest -> newest) of pending unpaid billing cycles for a member.
 * Works identically on new records and legacy JSON backups lacking per-month accrual rows.
 */
export const getPendingBillingCycles = (
  member: Member,
  settings: GymSettings,
  referenceDate?: Date
): PendingBillingBreakdown => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const basePlanFee = resolveEffectivePlanFee(member.planFee, settings.monthlyFee);
  const discount = typeof member.discount === 'number' && member.discount > 0 ? member.discount : 0;
  const netPlanFee = Math.max(0, basePlanFee - discount);
  const storedDue = Math.max(0, Number(member.dueAmount || 0));
  const computedDue =
    storedDue > 0 ? storedDue : Math.max(0, computeMemberDueStatus(member, settings, now).dueAmount);

  if (computedDue <= 0) {
    return { cycles: [], unpaidAdmissionDue: 0, totalDue: 0, netPlanFee };
  }

  const unpaidAdmissionDue =
    member.admissionStatus === 'Pending' && (member.admissionFee || 0) > 0
      ? Math.max(
          0,
          Math.min(
            computedDue,
            Math.max(0, member.admissionFee - Math.max(0, Number(member.totalPaid || 0)))
          )
        )
      : 0;
  const planDue = Math.max(0, computedDue - unpaidAdmissionDue);
  if (planDue <= 0 || netPlanFee <= 0) {
    return { cycles: [], unpaidAdmissionDue, totalDue: computedDue, netPlanFee };
  }

  const durationMonths = resolvePlanDurationMonths(
    member.plan,
    settings,
    member.planDurationMonths
  );
  const parsedJoined = parseFlexibleDate(member.joinedDate || member.billingStartDate || '');
  const parsedStart = parseFlexibleDate(member.billingStartDate || member.joinedDate || '');
  const preferredDay =
    settings?.dueDatePolicy === '1st of every month'
      ? 1
      : !isNaN(parsedJoined.getTime()) && parsedJoined.getDate() > 0
      ? parsedJoined.getDate()
      : !isNaN(parsedStart.getTime()) && parsedStart.getDate() > 0
      ? parsedStart.getDate()
      : 1;

  // Determine the exclusive upper boundary (`endAnchor`) of the newest pending cycle
  let endAnchor = member.nextDueDate || todayIso;
  if (storedDue === 0) {
    let cursor = endAnchor;
    let guard = 0;
    while (cursor <= todayIso && guard < 24) {
      const next = calculateNextDueDate(cursor, durationMonths, settings.dueDatePolicy, preferredDay);
      if (!next || next === cursor) break;
      cursor = next;
      guard++;
    }
    endAnchor = cursor;
  }

  let remainingPlanDue = planDue;
  let cursorEnd = endAnchor;
  const newestFirst: PendingBillingCycle[] = [];
  for (let step = 0; step < 36 && remainingPlanDue > 0 && newestFirst.length < 24; step++) {
    const startIso = rewindDueDate(cursorEnd, durationMonths, preferredDay);
    if (!startIso || startIso === cursorEnd) break;

    const parsedStartCycle = parseFlexibleDate(startIso);
    const parsedEndCycle = parseFlexibleDate(cursorEnd);
    const periodLabel = !isNaN(parsedStartCycle.getTime())
      ? formatMonthYearPeriod(parsedStartCycle)
      : startIso.slice(0, 7);
    const shortPeriodLabel = !isNaN(parsedStartCycle.getTime())
      ? formatShortMonthYear(parsedStartCycle)
      : periodLabel;
    const isoMonth = startIso.slice(0, 7);

    const isAlreadyWaived = Boolean(
      member.waivedPeriods &&
        (member.waivedPeriods.includes(periodLabel) || member.waivedPeriods.includes(isoMonth))
    );

    if (!isAlreadyWaived) {
      const charge = Math.min(remainingPlanDue, netPlanFee);
      remainingPlanDue -= charge;
      const startDisp = !isNaN(parsedStartCycle.getTime()) ? formatDate(parsedStartCycle) : startIso;
      const endDisp = !isNaN(parsedEndCycle.getTime()) ? formatFullDate(parsedEndCycle) : cursorEnd;
      newestFirst.push({
        id: `${isoMonth}-${startIso}`,
        periodLabel,
        shortPeriodLabel,
        isoMonth,
        startIso,
        endIso: cursorEnd,
        spanLabel: `${startDisp} → ${endDisp}`,
        amount: charge,
        isPast: cursorEnd <= todayIso,
      });
    }

    cursorEnd = startIso;
  }

  if (remainingPlanDue > 0 && newestFirst.length > 0) {
    newestFirst[newestFirst.length - 1].amount += remainingPlanDue;
  }

  const cycles = newestFirst.reverse();
  return {
    cycles,
    unpaidAdmissionDue,
    totalDue: computedDue,
    netPlanFee,
  };
};

/**
 * Marks a single missed/past pending cycle as Absent (`₹0` charged), subtracting only that
 * cycle's fee from `dueAmount`, recording an audit trail row, updating Pending slips cleanly,
 * and never erasing `admissionStatus: 'Pending'` or other owed months.
 */
export const applyMarkPastCycleAbsent = (
  m: Member,
  cycle: { periodLabel: string; amount: number; isoMonth?: string; isPast?: boolean },
  settings: GymSettings,
  referenceDate?: Date
): Member => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
  const currentPeriod = formatMonthYearPeriod(now);
  const storedDue = Math.max(0, Number(m.dueAmount || 0));
  const computed = storedDue > 0 ? storedDue : computeMemberDueStatus(m, settings, now).dueAmount;
  const currentDue = Math.max(0, computed);

  const unpaidAdmissionDue =
    m.admissionStatus === 'Pending' && (m.admissionFee || 0) > 0
      ? Math.max(
          0,
          Math.min(
            currentDue,
            Math.max(0, m.admissionFee - Math.max(0, Number(m.totalPaid || 0)))
          )
        )
      : 0;
  const maxWaivablePlanDue = Math.max(0, currentDue - unpaidAdmissionDue);
  const deductAmount = Math.max(0, Math.min(maxWaivablePlanDue, Math.round(cycle.amount || 0)));
  const newDue = Math.max(0, currentDue - deductAmount);

  const updatedWaivedPeriods = Array.from(
    new Set([...(m.waivedPeriods || []), cycle.periodLabel])
  );

  let nextDueStr = m.nextDueDate;
  let nextLastBilled = m.lastBilledPeriod;
  if (newDue <= unpaidAdmissionDue && (!nextDueStr || nextDueStr <= todayIso)) {
    const advanced = advanceDueDatePastToday(m, settings, todayIso, now);
    nextDueStr = advanced.nextDueStr;
    nextLastBilled = advanced.primaryPeriod;
  } else if (newDue === 0 && !nextLastBilled) {
    nextLastBilled = currentPeriod;
  }

  const absentHistoryItem: MemberHistoryItem = {
    id: generateUniqueId('HIS-ABS'),
    monthYear: cycle.periodLabel,
    date: fullDateStr,
    status: 'Waived',
    details: `Absent Month Marked (${cycle.periodLabel}) - ₹0 Charged`,
    amount: 0,
    totalFee: deductAmount,
    remainingBalance: newDue,
    planName: m.plan,
  };

  let cleanedHistory: MemberHistoryItem[];
  if (newDue === 0) {
    cleanedHistory = pruneSettledPendingHistory(m.history, 0, currentPeriod);
  } else {
    cleanedHistory = (m.history || []).map((h) => {
      if (h.status === 'Pending' && !h.id?.startsWith('HIS-REF') && !/\(REFUNDED\)/i.test(h.details || '')) {
        return {
          ...h,
          totalFee: newDue,
          remainingBalance: newDue,
        };
      }
      return h;
    });
  }

  const newStatus: PaymentStatus =
    newDue > 0 ? (Number(m.totalPaid || 0) > 0 ? 'PARTIAL' : 'PENDING') : 'PAID';

  const existingAdvance = Math.max(0, Number(m.advanceCredit || 0));
  const dueStatusText =
    newDue > 0
      ? `Due ₹${newDue}`
      : existingAdvance > 0
      ? `Advance: ₹${existingAdvance}`
      : 'Waived';

  return {
    ...m,
    status: newStatus,
    dueAmount: newDue,
    dueStatusText,
    pausedDueAmount: m.isAbsent ? newDue : m.pausedDueAmount,
    nextDueDate: nextDueStr,
    lastBilledPeriod: nextLastBilled,
    waivedPeriods: updatedWaivedPeriods,
    updatedAt: now.toISOString(),
    history: [absentHistoryItem, ...cleanedHistory],
  };
};