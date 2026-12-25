import { Member, PaymentTransaction, FinancialStats } from '../types';
import {
  cleanPhoneNumber,
  escapeCsvCell,
  getStandardIndian10Digit,
  toLocalISODate,
} from './format';
import { isMemberBillingPaused, parsePaymentDate, resolveEffectivePlanFee } from './billing';
import { parseFlexibleDate } from './migrations';

/**
 * Calculates derived dynamic financial and membership statistics.
 * Keeps target bounded to the current month to avoid lifetime debt skew.
 * Supports referenceDate for deterministic testing.
 */
export const calculateFinancialStats = (
  computedMembers: Member[],
  payments: PaymentTransaction[],
  referenceDate?: Date
): FinancialStats => {
  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const thisMonthIsoPrefix = todayIso.slice(0, 7); // 'YYYY-MM'
  const thisMonth = now.getMonth();
  const thisYear = now.getFullYear();
  const prevMonth = thisMonth === 0 ? 11 : thisMonth - 1;
  const prevYear = thisMonth === 0 ? thisYear - 1 : thisYear;

  // Week calculation (Monday as start of week)
  const dayOfWeek = now.getDay();
  const diffToMonday = (dayOfWeek + 6) % 7;
  const startOfWeekTime = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - diffToMonday,
    0,
    0,
    0,
    0
  ).getTime();
  const nowTime = now.getTime();

  // Single pass over computedMembers (O(N) without intermediate array allocations)
  let activeCount = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let expiredCount = 0;
  let totalPending = 0;
  let currentMonthPending = 0;

  for (let i = 0; i < computedMembers.length; i++) {
    const m = computedMembers[i];
    if (m.isArchived) continue;
    activeCount++;
    totalPending += m.dueAmount;

    if (m.status === 'PAID') {
      paidCount++;
    } else {
      pendingCount++;
      if (m.nextDueDate && m.nextDueDate < todayIso) {
        expiredCount++;
      }
      if (
        m.dueAmount > 0 &&
        (!m.billingStartDate || m.billingStartDate.slice(0, 7) <= thisMonthIsoPrefix)
      ) {
        currentMonthPending += m.dueAmount;
      }
    }
  }

  // Single pass over payments (parses each payment date at most once)
  let totalCollected = 0;
  let thisMonthTotal = 0;
  let thisWeekTotal = 0;
  let prevMonthTotal = 0;

  for (let i = 0; i < payments.length; i++) {
    const p = payments[i];
    if ((p.status && p.status !== 'Completed') || p.subMode === 'Advance Credit') {
      continue;
    }
    totalCollected += p.amount;
    const parsed = parsePaymentDate(p);
    if (parsed.confidence === 'unknown') continue;

    const pMonth = parsed.date.getMonth();
    const pYear = parsed.date.getFullYear();
    const pTime = parsed.date.getTime();

    if (pMonth === thisMonth && pYear === thisYear) {
      thisMonthTotal += p.amount;
    } else if (pMonth === prevMonth && pYear === prevYear) {
      prevMonthTotal += p.amount;
    }

    if (pTime >= startOfWeekTime && pTime <= nowTime) {
      thisWeekTotal += p.amount;
    }
  }

  const monthlyTarget = thisMonthTotal + currentMonthPending;
  const settlementRatio =
    monthlyTarget > 0
      ? Math.min(100, Math.max(0, Math.round((thisMonthTotal / monthlyTarget) * 100)))
      : 100;

  const collectionGrowthPct =
    prevMonthTotal > 0
      ? Math.round(((thisMonthTotal - prevMonthTotal) / prevMonthTotal) * 100)
      : thisMonthTotal > 0
      ? 100
      : 0;

  const outstandingRatePct =
    monthlyTarget > 0
      ? Math.min(100, Math.max(0, Number(((totalPending / monthlyTarget) * 100).toFixed(1))))
      : 0;

  return {
    totalCollected,
    thisMonthCollected: thisMonthTotal,
    thisWeekCollected: thisWeekTotal,
    totalPending,
    settlementRatio,
    activeCount,
    paidCount,
    pendingCount,
    expiredCount,
    collectionGrowthPct,
    outstandingRatePct,
  };
};

export type PaymentFilterTab = 'ALL' | 'UPI' | 'CASH' | 'PARTIAL';

/**
 * Filters a month's payment transactions consistently with tab badge counters:
 * `UPI` and `CASH` include only non-refunded, non-advance-credit transactions so
 * list row counts always match tab badge counts.
 */
export const filterMonthTransactionsForTab = (
  monthTxns: PaymentTransaction[],
  activeFilter: PaymentFilterTab,
  searchQuery = ''
): PaymentTransaction[] => {
  const q = searchQuery.toLowerCase().trim();
  return monthTxns.filter((p) => {
    const isCompletedRealTxn = (!p.status || p.status === 'Completed') && p.subMode !== 'Advance Credit';
    if (activeFilter === 'UPI' && !(isCompletedRealTxn && p.mode === 'UPI')) {
      return false;
    }
    if (activeFilter === 'CASH' && !(isCompletedRealTxn && p.mode === 'CASH')) {
      return false;
    }
    if (activeFilter === 'PARTIAL' && !(p.status !== 'Refunded' && (p.remainingBalance ?? 0) > 0)) {
      return false;
    }
    if (!q) return true;
    const rawDigits = cleanPhoneNumber(q);
    const stdQueryPhone = rawDigits.length >= 6 ? getStandardIndian10Digit(rawDigits) : '';
    const memberStdPhone = p.memberPhone ? getStandardIndian10Digit(p.memberPhone) : '';
    return Boolean(
      (p.memberName && p.memberName.toLowerCase().includes(q)) ||
        (p.memberPhone && p.memberPhone.includes(q)) ||
        (rawDigits && p.memberPhone && cleanPhoneNumber(p.memberPhone).includes(rawDigits)) ||
        (stdQueryPhone && memberStdPhone && memberStdPhone.includes(stdQueryPhone)) ||
        (p.receiptNumber && p.receiptNumber.toLowerCase().includes(q))
    );
  });
};

export interface StatementDueMemberRow {
  id: string;
  name: string;
  phone: string;
  planName: string;
  dueAmount: number;
  dueDateStr: string;
  dueStatusText: string;
  paidThisMonth: number;
}

const getMemberJoinMonthIso = (m: { billingStartDate?: string; joinedDate?: string }): string => {
  if (m.billingStartDate && /^\d{4}-\d{2}/.test(m.billingStartDate)) {
    return m.billingStartDate.slice(0, 7);
  }
  if (m.joinedDate) {
    const parsed = parseFlexibleDate(m.joinedDate);
    if (!isNaN(parsed.getTime())) {
      const iso = toLocalISODate(parsed);
      if (iso) return iso.slice(0, 7);
    }
  }
  return '1970-01';
};

/**
 * Computes unpaid/due members for any selected statement month without leaking
 * one-time initial admission fees into recurring monthly dues.
 */
export const computeDueMembersForStatementMonth = (params: {
  members: Member[];
  paidByMemberMap: Map<string, number>;
  isCurrentMonth: boolean;
  targetDate: Date;
  displayMonthString: string;
  /** When true, absent members are fee-paused and excluded from dues. */
  absentMonthPolicy?: boolean;
}): StatementDueMemberRow[] => {
  const { members, paidByMemberMap, isCurrentMonth, targetDate, displayMonthString } = params;
  const absentMonthPolicy = params.absentMonthPolicy ?? true;
  const targetMonth = targetDate.getMonth();
  const targetYear = targetDate.getFullYear();
  const targetMonthIso = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`;
  const results: StatementDueMemberRow[] = [];

  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m.isArchived) continue;
    if (isMemberBillingPaused(m, absentMonthPolicy)) continue;

    if (isCurrentMonth) {
      if (m.dueAmount <= 0) continue;
      results.push({
        id: m.id,
        name: m.fullName,
        phone: m.phone,
        planName: m.plan || 'Standard Plan',
        dueAmount: m.dueAmount,
        dueDateStr: m.nextDueDate || '—',
        dueStatusText: m.dueStatusText || (m.status === 'PENDING' ? 'Pending' : 'Due'),
        paidThisMonth: paidByMemberMap.get(m.id) || 0,
      });
      continue;
    }

    if (getMemberJoinMonthIso(m) > targetMonthIso) continue;

    const monthHistoryItems = (m.history || []).filter((h) => h.monthYear === displayMonthString);
    const paidThisMonth = paidByMemberMap.get(m.id) || 0;
    let dueAmount = 0;

    if (monthHistoryItems.length > 0) {
      const nonRefundHistory = monthHistoryItems.filter(
        (h) => !h.id?.startsWith('HIS-REF') && !/\((?:REFUNDED|CANCELLED)\)/i.test(h.details || '')
      );
      const latestItem = nonRefundHistory[0] || monthHistoryItems[0];
      if (
        !latestItem ||
        latestItem.status === 'Cleared' ||
        latestItem.status === 'Waived' ||
        (latestItem.remainingBalance ?? 0) <= 0
      ) {
        continue;
      }
      dueAmount = Math.max(0, latestItem.remainingBalance ?? 0);
    } else {
      if (m.nextDueDate && m.nextDueDate.slice(0, 7) > targetMonthIso && m.dueAmount <= 0) {
        continue;
      }
      const durationMonths = m.planDurationMonths || 1;
      const wasDueThisMonth = Boolean(m.nextDueDate && m.nextDueDate.slice(0, 7) <= targetMonthIso);
      if (durationMonths > 1 && m.dueAmount <= 0 && !wasDueThisMonth) continue;

      const expectedFee = Math.max(
        0,
        resolveEffectivePlanFee(m.planFee, 500) - (m.discount || 0)
      );
      if (m.advanceCredit && m.advanceCredit >= expectedFee) continue;
      dueAmount = Math.max(0, expectedFee - paidThisMonth);
      if (dueAmount <= 0) continue;
    }

    results.push({
      id: m.id,
      name: m.fullName,
      phone: m.phone,
      planName: m.plan || 'Standard Plan',
      dueAmount,
      dueDateStr: m.nextDueDate || '—',
      dueStatusText: m.dueStatusText || (m.status === 'PENDING' ? 'Pending' : 'Due'),
      paidThisMonth,
    });
  }

  return results.sort((a, b) => b.dueAmount - a.dueAmount);
};

/**
 * Computes collection growth (%) and outstanding rate (%) specifically for the
 * selected calendar month rather than reusing the current month's stats.
 */
export const computeSelectedMonthBadges = (params: {
  payments: PaymentTransaction[];
  targetDate: Date;
  monthTotalCollected: number;
  totalOutstandingDues: number;
}): { collectionGrowthPct: number; outstandingRatePct: number } => {
  const { payments, targetDate, monthTotalCollected, totalOutstandingDues } = params;
  const selMonth = targetDate.getMonth();
  const selYear = targetDate.getFullYear();
  const prevMonth = selMonth === 0 ? 11 : selMonth - 1;
  const prevYear = selMonth === 0 ? selYear - 1 : selYear;

  let prevMonthTotal = 0;
  for (let i = 0; i < payments.length; i++) {
    const p = payments[i];
    if ((p.status && p.status !== 'Completed') || p.subMode === 'Advance Credit') continue;
    const parsed = parsePaymentDate(p);
    if (parsed.confidence === 'unknown') continue;
    if (parsed.date.getMonth() === prevMonth && parsed.date.getFullYear() === prevYear) {
      prevMonthTotal += p.amount;
    }
  }

  const collectionGrowthPct =
    prevMonthTotal > 0
      ? Math.round(((monthTotalCollected - prevMonthTotal) / prevMonthTotal) * 100)
      : monthTotalCollected > 0
      ? 100
      : 0;

  const target = monthTotalCollected + totalOutstandingDues;
  const outstandingRatePct =
    target > 0
      ? Math.min(100, Math.max(0, Number(((totalOutstandingDues / target) * 100).toFixed(1))))
      : 0;

  return { collectionGrowthPct, outstandingRatePct };
};

/**
 * Generates CSV payment ledger content whose numeric `Amount` column sums
 * cleanly to dashboard `totalCollected` (excluding Refunded & Advance Credit),
 * while preserving original recorded amounts and entry type in dedicated columns.
 */
export const buildLedgerCsvContent = (payments: PaymentTransaction[]): string => {
  const header = 'Receipt,Member,Phone,Amount,RecordedAmount,Mode,Type,Date,Status\n';
  const rows = payments.map((p) => {
    const isRefunded = p.status === 'Refunded';
    const isAdvanceCredit = p.subMode === 'Advance Credit';
    const isCollected = (!p.status || p.status === 'Completed') && !isAdvanceCredit;
    const collectedAmount = isCollected ? p.amount : 0;
    const entryType = isRefunded
      ? 'Refunded'
      : isAdvanceCredit
      ? 'Advance Credit'
      : 'Collection';
    return `${escapeCsvCell(p.receiptNumber)},${escapeCsvCell(p.memberName)},${escapeCsvCell(
      p.memberPhone
    )},${collectedAmount},${p.amount},${escapeCsvCell(p.mode)},${escapeCsvCell(
      entryType
    )},${escapeCsvCell(p.dateStr)},${escapeCsvCell(p.status)}`;
  });
  return header + rows.join('\n');
};

export interface PaymentTabSummary {
  monthPayments: PaymentTransaction[];
  allCount: number;
  upiCount: number;
  cashCount: number;
  partialCount: number;
  adjustedCount: number;
  upiTotal: number;
  cashTotal: number;
  allTabLabel: 'All' | 'All Logs';
}

/**
 * Single-pass monthly payment tab summary that reconciles `All Logs`
 * (`upiCount + cashCount + adjustedCount`) and surfaces a clear label when
 * Refunded or non-cash Advance Credit entries are included.
 */
export const buildPaymentTabSummary = (
  allMonthTxns: PaymentTransaction[]
): PaymentTabSummary => {
  const completedList: PaymentTransaction[] = [];
  let upiCount = 0;
  let cashCount = 0;
  let partialCount = 0;
  let adjustedCount = 0;
  let upiTotal = 0;
  let cashTotal = 0;

  for (let i = 0; i < allMonthTxns.length; i++) {
    const p = allMonthTxns[i];
    if (p.status !== 'Refunded' && (p.remainingBalance ?? 0) > 0) {
      partialCount++;
    }
    const isCompletedReal = (!p.status || p.status === 'Completed') && p.subMode !== 'Advance Credit';
    if (isCompletedReal) {
      completedList.push(p);
      if (p.mode === 'UPI') {
        upiCount++;
        upiTotal += p.amount;
      } else if (p.mode === 'CASH') {
        cashCount++;
        cashTotal += p.amount;
      } else {
        adjustedCount++;
      }
    } else {
      adjustedCount++;
    }
  }

  return {
    monthPayments: completedList,
    allCount: allMonthTxns.length,
    upiCount,
    cashCount,
    partialCount,
    adjustedCount,
    upiTotal,
    cashTotal,
    allTabLabel: adjustedCount > 0 ? 'All Logs' : 'All',
  };
};

export type MemberFilterTab = 'ALL' | 'PENDING' | 'PAID' | 'DUE_SOON' | 'ARCHIVED';

/**
 * Automatically returns the member filter to 'ALL' once the last archived member
 * is restored or removed so the user never lands on a phantom empty Archived screen.
 */
export const resolveEffectiveMemberFilter = (
  currentFilter: MemberFilterTab,
  archivedCount: number
): MemberFilterTab => {
  if (currentFilter === 'ARCHIVED' && archivedCount <= 0) {
    return 'ALL';
  }
  return currentFilter;
};
