import {
  Member,
  MemberHistoryItem,
  PaymentTransaction,
  GymSettings,
  PaymentStatus,
} from '../types';
import {
  formatDate,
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

/**
 * Computes live due status, overdue days, and remaining amount for a member.
 * Supports referenceDate for deterministic testing.
 */
export const computeMemberDueStatus = (
  member: Member,
  settings: GymSettings,
  referenceDate?: Date
): MemberDueStatusResult => {
  if (member.isArchived) {
    return {
      dueStatusText: 'Archived Member',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    };
  }

  // Absent Month Policy: freeze dues when member is marked absent
  if (settings.absentMonthPolicy && member.isAbsent) {
    return {
      dueStatusText: 'Absent (Fee Paused by Policy)',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    };
  }

  const now = referenceDate || new Date();
  const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const currentPeriod = formatMonthYearPeriod(now);
  const currentIsoPeriod = toLocalISODate(now).slice(0, 7);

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

  // If fee was explicitly waived for the current period and dueAmount is 0, keep Paid/Waived
  if (
    member.dueAmount === 0 &&
    Array.isArray(member.waivedPeriods) &&
    (member.waivedPeriods.includes(currentPeriod) ||
      member.waivedPeriods.includes(currentIsoPeriod))
  ) {
    return {
      dueStatusText: 'Waived',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    };
  }

  if (member.dueAmount > 0) {
    const effectiveStoredDue = Math.max(0, member.dueAmount - (member.advanceCredit || 0));
    if (effectiveStoredDue === 0) {
      const remainingAdvance = Math.max(0, (member.advanceCredit || 0) - member.dueAmount);
      return {
        dueStatusText: remainingAdvance > 0 ? `Advance: ₹${remainingAdvance}` : 'Covered by Advance',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    }
    const displayStatus: PaymentStatus =
      member.status === 'PARTIAL' && diffDays <= 0 ? 'PARTIAL' : 'PENDING';
    if (diffDays > 0) {
      return {
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: effectiveStoredDue,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      };
    } else if (diffDays === 0) {
      return {
        dueStatusText: 'Due today',
        status: displayStatus,
        dueAmount: effectiveStoredDue,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    } else {
      const daysLeft = Math.abs(diffDays);
      return {
        dueStatusText:
          member.status === 'PARTIAL'
            ? `₹${effectiveStoredDue} remaining`
            : `Due in ${daysLeft} day${daysLeft > 1 ? 's' : ''}`,
        status: displayStatus,
        dueAmount: effectiveStoredDue,
        isOverdue: false,
        daysRemainingOrOverdue: daysLeft,
      };
    }
  }

  if (diffDays > 0) {
    const netPlanFee = Math.max(0, (member.planFee || 500) - (member.discount || 0));
    const effectiveDue = Math.max(0, netPlanFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return {
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      };
    } else {
      return {
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    }
  } else if (diffDays === 0) {
    const netPlanFee = Math.max(0, (member.planFee || 500) - (member.discount || 0));
    const effectiveDue = Math.max(0, netPlanFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return {
        dueStatusText: 'Due today',
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    } else {
      return {
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    }
  } else {
    const daysLeft = Math.abs(diffDays);
    return {
      dueStatusText:
        (member.advanceCredit || 0) > 0 ? `Advance: ₹${member.advanceCredit}` : 'Fees Cleared',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: daysLeft,
    };
  }
};

/**
 * Parses payment transaction date with confidence tagging.
 * Prioritizes `createdAt` and explicit calendar strings in `dateStr` BEFORE
 * checking relative labels ('Today' / 'Yesterday') so legacy records with
 * `dateGroup: 'TODAY'` and a past `dateStr` ("15 Jan 2026") are never misclassified as today.
 */
export const parsePaymentDate = (
  p: PaymentTransaction
): { date: Date; confidence: 'exact' | 'legacy' | 'unknown' } => {
  if (p.createdAt) {
    const d = new Date(p.createdAt);
    if (!isNaN(d.getTime())) {
      return { date: d, confidence: 'exact' };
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
      return { date: new Date(1970, 0, 1), confidence: 'unknown' };
    }
    const parsed = parseFlexibleDate(p.dateStr, undefined, fallbackYear);
    if (!isNaN(parsed.getTime())) {
      if (fallbackYear && !/\b20\d{2}\b/.test(p.dateStr)) {
        parsed.setFullYear(fallbackYear);
      }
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

  return { date: new Date(1970, 0, 1), confidence: 'unknown' };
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
        history: [historyItem, ...(m.history || [])],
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
    // or settling an already due / elapsed cycle:
    const wasAdvancePayment = Boolean(
      targetTxn.previousNextDueDate &&
      targetTxn.previousNextDueDate > (targetTxn.createdAt?.slice(0, 10) || refundTimeStr.slice(0, 10))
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
          restoredNextDueDate =
            rewindDueDate(m.nextDueDate, monthsToRewind) || targetTxn.previousNextDueDate || m.nextDueDate;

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
  const restoredAdmissionStatus: 'Waived' | 'Pending' | 'Paid' =
    m.admissionStatus === 'Waived'
      ? 'Waived'
      : (m.admissionFee || 0) === 0
      ? 'Paid'
      : newTotalPaid >= (m.admissionFee || 0) && (newDue === 0 || newDue <= netCharge)
      ? 'Paid'
      : 'Pending';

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