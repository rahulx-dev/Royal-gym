import { Member, PaymentTransaction, FinancialStats } from '../types';
import { toLocalISODate } from './format';
import { parsePaymentDate } from './billing';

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
  const activeMembers = computedMembers.filter((m) => !m.isArchived);
  const completedPayments = payments.filter(
    (p) => (!p.status || p.status === 'Completed') && p.subMode !== 'Advance Credit'
  );
  const totalCollected = completedPayments.reduce((acc, curr) => acc + curr.amount, 0);
  const totalPending = activeMembers.reduce((acc, curr) => acc + curr.dueAmount, 0);

  const now = referenceDate || new Date();
  const todayIso = toLocalISODate(now);
  const thisMonthIsoPrefix = todayIso.slice(0, 7); // 'YYYY-MM'
  const activeCount = activeMembers.length;

  // Use computed status (consistent with absentMonthPolicy, advanceCredit & due policies)
  const paidCount = activeMembers.filter((m) => m.status === 'PAID').length;
  const pendingCount = activeMembers.filter(
    (m) => m.status === 'PENDING' || m.status === 'PARTIAL'
  ).length;

  // Expired / Overdue: only active members whose nextDueDate is strictly past today and not cleared
  const expiredCount = activeMembers.filter(
    (m) => m.status !== 'PAID' && Boolean(m.nextDueDate && m.nextDueDate < todayIso)
  ).length;

  const thisMonth = now.getMonth();
  const thisYear = now.getFullYear();
  const prevMonth = thisMonth === 0 ? 11 : thisMonth - 1;
  const prevYear = thisMonth === 0 ? thisYear - 1 : thisYear;

  const thisMonthTotal = completedPayments
    .filter((p) => {
      const parsed = parsePaymentDate(p);
      if (parsed.confidence === 'unknown') return false;
      return parsed.date.getMonth() === thisMonth && parsed.date.getFullYear() === thisYear;
    })
    .reduce((acc, c) => acc + c.amount, 0);

  // Week calculation (Monday as start of week)
  const dayOfWeek = now.getDay();
  const diffToMonday = (dayOfWeek + 6) % 7;
  const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
  startOfWeek.setHours(0, 0, 0, 0);

  const thisWeekTotal = completedPayments
    .filter((p) => {
      const parsed = parsePaymentDate(p);
      if (parsed.confidence === 'unknown') return false;
      return parsed.date.getTime() >= startOfWeek.getTime() && parsed.date.getTime() <= now.getTime();
    })
    .reduce((acc, c) => acc + c.amount, 0);

  const prevMonthTotal = completedPayments
    .filter((p) => {
      const parsed = parsePaymentDate(p);
      if (parsed.confidence === 'unknown') return false;
      return parsed.date.getMonth() === prevMonth && parsed.date.getFullYear() === prevYear;
    })
    .reduce((acc, c) => acc + c.amount, 0);

  // Monthly Target = collected this month + active dues falling in or prior to this month.
  // Active members with dueAmount > 0 whose billing started on or before this month are included,
  // even if recurring billing or initial plan period already stepped nextDueDate into the next cycle.
  const currentMonthPending = activeMembers
    .filter(
      (m) =>
        m.status !== 'PAID' &&
        m.dueAmount > 0 &&
        (!m.billingStartDate || m.billingStartDate.slice(0, 7) <= thisMonthIsoPrefix)
    )
    .reduce((acc, curr) => acc + curr.dueAmount, 0);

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
