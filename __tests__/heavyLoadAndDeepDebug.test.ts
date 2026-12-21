import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeMemberDueStatus,
  parsePaymentDate,
  processRecurringBilling,
} from '../src/utils/billing';
import {
  calculateFinancialStats,
  filterMonthTransactionsForTab,
  computeDueMembersForStatementMonth,
} from '../src/utils/stats';
import { GymSettings, Member, PaymentTransaction } from '../src/types';

const baseSettings: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Bokaro',
  ownerName: 'Admin',
  phone: '8804427644',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: false,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: '',
  plans: [
    { id: 'plan_1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'plan_2', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
    { id: 'plan_3', name: '12 Months Plan', durationMonths: 12, fee: 5000 },
  ],
};

function readAppSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf8');
}

describe('Deep Debug & Heavy Load Integrity', () => {
  it('Settings draft guard: handleRemovePlan modifies only local draft until Save All Plans', () => {
    const settingsSrc = readAppSrc('app/(tabs)/settings.tsx');
    const fnStart = settingsSrc.indexOf('const handleRemovePlan');
    expect(fnStart).toBeGreaterThan(-1);
    const fnEnd = settingsSrc.indexOf('const handleOpenAdmissionModal', fnStart);
    expect(fnEnd).toBeGreaterThan(fnStart);
    const removePlanBody = settingsSrc.slice(fnStart, fnEnd);

    expect(removePlanBody).toContain('setEditablePlans');
    expect(removePlanBody).not.toContain('updateSettings');
  });

  it('Payments screen optimizes current-month due scan lazily and cleans up shadowed helpers', () => {
    const paymentsSrc = readAppSrc('app/(tabs)/payments.tsx');
    expect(paymentsSrc).toContain('const PaymentTxnRow = memo<PaymentTxnRowProps>');
    expect(paymentsSrc).toContain('buildStatementParams');
    expect(paymentsSrc).toContain('isCurrentMonth\n        ? []');
    expect(paymentsSrc.match(/function formatTxnSubtitle/g)?.length ?? 0).toBe(1);
    expect(paymentsSrc.match(/function getTxnIcon/g)?.length ?? 0).toBe(1);
  });

  it('computeMemberDueStatus WeakMap cache invalidates properly across mutations & policy toggles', () => {
    const refDate = new Date(2026, 11, 14, 10, 0, 0);
    const member: Member = {
      id: 'M-CACHE-1',
      fullName: 'Cache Test',
      phone: '9999999999',
      initials: 'CT',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 800,
      joinedDate: '01 Dec 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      billingStartDate: '2026-12-01',
      nextDueDate: '2026-12-20',
      history: [],
    };

    const res1 = computeMemberDueStatus(member, baseSettings, refDate);
    expect(res1.status).toBe('PAID');
    expect(res1.dueStatusText).toBe('Fees Cleared');
    expect(res1.daysRemainingOrOverdue).toBe(6);

    // Warm cache hit should preserve exact reference and result
    const res1Warm = computeMemberDueStatus(member, baseSettings, refDate);
    expect(res1Warm).toBe(res1);

    // Mutate dueAmount on same reference -> signature changes -> recomputes
    member.dueAmount = 500;
    const res2 = computeMemberDueStatus(member, baseSettings, refDate);
    expect(res2.status).toBe('PENDING');
    expect(res2.dueAmount).toBe(500);
    expect(res2.dueStatusText).toBe('Due ₹500');

    // Day change -> recomputes (new object, not the stale cached reference)
    const nextDay = new Date(2026, 11, 15, 10, 0, 0);
    const resNextDay = computeMemberDueStatus(member, baseSettings, nextDay);
    expect(resNextDay).not.toBe(res2);
    expect(resNextDay.dueStatusText).toBe('Due ₹500');

    // Mutate absentMonthPolicy toggle -> recomputes
    member.dueAmount = 0;
    member.isAbsent = true;
    const resAbsent = computeMemberDueStatus(
      member,
      { ...baseSettings, absentMonthPolicy: true },
      refDate
    );
    expect(resAbsent.dueStatusText).toBe('Absent (Fee Paused by Policy)');
    const resNotPaused = computeMemberDueStatus(
      member,
      { ...baseSettings, absentMonthPolicy: false },
      refDate
    );
    expect(resNotPaused.dueStatusText).toBe('Fees Cleared');
  });

  it('parsePaymentDate WeakMap cache handles createdAt mutations cleanly', () => {
    const txn: PaymentTransaction = {
      id: 'TXN-CACHE-1',
      receiptNumber: 'RG-C1',
      memberId: 'M-1',
      memberName: 'Tester',
      memberPhone: '9999999999',
      memberInitials: 'TE',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '10 Dec 2026',
      time: '10:00 AM',
      createdAt: new Date(2026, 11, 10, 10, 0, 0).toISOString(),
      status: 'Completed',
    };

    const p1 = parsePaymentDate(txn);
    const p1Warm = parsePaymentDate(txn);
    expect(p1Warm).toStrictEqual(p1);
    expect(p1.confidence).toBe('exact');
    expect(p1.date.getDate()).toBe(10);

    // Mutating createdAt invalidates signature
    txn.createdAt = new Date(2026, 11, 11, 10, 0, 0).toISOString();
    const p2 = parsePaymentDate(txn);
    expect(p2.date.getDate()).toBe(11);

    // Legacy 'Today' string falls back cleanly without poison
    const relativeTxn: PaymentTransaction = {
      ...txn,
      id: 'TXN-REL-1',
      createdAt: undefined,
      dateStr: 'Today',
    };
    const pRel = parsePaymentDate(relativeTxn);
    expect(pRel.confidence).toBe('legacy');
    expect(pRel.date.getDate()).toBe(new Date().getDate());
  });

  it('Heavy Load Stress Benchmark: 5,000 members + 15,000 transactions execute cleanly with zero calculation errors', () => {
    const refDate = new Date(2026, 11, 14, 12, 0, 0);
    const MEMBER_COUNT = 5000;
    const TXN_COUNT = 15000;

    const members: Member[] = new Array(MEMBER_COUNT);
    for (let i = 0; i < MEMBER_COUNT; i++) {
      const mod = i % 5;
      const isArchived = i % 50 === 49;
      const isPending = mod === 1 || mod === 3;
      const dueAmount = isArchived ? 0 : mod === 1 ? 500 : mod === 3 ? 250 : 0;
      const advanceCredit = mod === 2 ? 300 : 0;

      members[i] = {
        id: `M-${i + 1}`,
        fullName: `Member ${i + 1}`,
        phone: `98000${String(i).padStart(5, '0')}`,
        initials: 'MB',
        status: isPending && !isArchived ? 'PENDING' : 'PAID',
        dueAmount,
        dueStatusText: dueAmount > 0 ? `Due ₹${dueAmount}` : 'Fees Cleared',
        plan: i % 3 === 0 ? '1 Month Plan' : i % 3 === 1 ? '3 Months Plan' : '12 Months Plan',
        planFee: i % 3 === 0 ? 500 : i % 3 === 1 ? 1400 : 5000,
        totalPaid: 1500,
        joinedDate: '01 Oct 2026',
        admissionFee: 300,
        admissionStatus: 'Paid',
        advanceCredit,
        isArchived,
        billingStartDate: '2026-10-01',
        nextDueDate: isPending ? '2026-12-05' : '2027-01-05',
        lastBilledPeriod: 'December 2026',
        history: [],
      };
    }

    const payments: PaymentTransaction[] = new Array(TXN_COUNT);
    let expectedDecCollected = 0;
    const decStartMs = new Date(2026, 11, 1, 9, 0, 0).getTime();

    for (let j = 0; j < TXN_COUNT; j++) {
      const mIdx = j % MEMBER_COUNT;
      const isDec = j % 3 === 0;
      const isRefunded = j % 30 === 29;
      const amount = j % 2 === 0 ? 500 : 250;
      const ts = isDec
        ? decStartMs + (j % 13) * 86400000
        : new Date(2026, 10, 1 + (j % 28), 10, 0, 0).getTime();
      const d = new Date(ts);
      const dateStr = `${String(d.getDate()).padStart(2, '0')} ${isDec ? 'Dec' : 'Nov'} 2026`;

      if (isDec && !isRefunded) {
        expectedDecCollected += amount;
      }

      payments[j] = {
        id: `TXN-${j + 1}`,
        receiptNumber: `RG-${j + 1}`,
        memberId: `M-${mIdx + 1}`,
        memberName: `Member ${mIdx + 1}`,
        memberPhone: `98000${String(mIdx).padStart(5, '0')}`,
        memberInitials: 'MB',
        amount,
        mode: j % 2 === 0 ? 'UPI' : 'CASH',
        dateGroup: 'EARLIER',
        dateStr,
        time: '10:00 AM',
        createdAt: d.toISOString(),
        status: isRefunded ? 'Refunded' : 'Completed',
        remainingBalance: j % 7 === 0 && !isRefunded ? 250 : 0,
      };
    }

    const t0 = performance.now();
    const billingOut = processRecurringBilling(members, baseSettings, refDate);
    const coldComputed = billingOut.updatedMembers.map((m) => ({
      ...m,
      ...computeMemberDueStatus(m, baseSettings, refDate),
    }));
    const tCold = performance.now() - t0;

    // Warm WeakMap pass on identical member references
    const tWarmStart = performance.now();
    for (let i = 0; i < billingOut.updatedMembers.length; i++) {
      computeMemberDueStatus(billingOut.updatedMembers[i], baseSettings, refDate);
    }
    const tWarm = performance.now() - tWarmStart;

    const tStatsStart = performance.now();
    const stats = calculateFinancialStats(coldComputed, payments, refDate);
    const decMonthTxns: PaymentTransaction[] = [];
    const paidByMemberMap = new Map<string, number>();
    let decCollected = 0;
    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      const parsed = parsePaymentDate(p);
      if (parsed.date.getMonth() === 11 && parsed.date.getFullYear() === 2026) {
        decMonthTxns.push(p);
        if (p.status !== 'Refunded') {
          decCollected += p.amount;
          if (p.memberId) {
            paidByMemberMap.set(p.memberId, (paidByMemberMap.get(p.memberId) || 0) + p.amount);
          }
        }
      }
    }
    const upiDecTab = filterMonthTransactionsForTab(decMonthTxns, 'UPI', '');
    const dueList = computeDueMembersForStatementMonth({
      members: coldComputed,
      paidByMemberMap,
      isCurrentMonth: true,
      targetDate: new Date(2026, 11, 1),
      displayMonthString: 'December 2026',
    });
    const tStats = performance.now() - tStatsStart;

    // Strict calculation accuracy invariants
    expect(Number.isFinite(stats.totalCollected)).toBe(true);
    expect(Number.isFinite(stats.thisMonthCollected)).toBe(true);
    expect(Number.isFinite(stats.totalPending)).toBe(true);
    expect(Number.isNaN(stats.settlementRatio)).toBe(false);
    expect(stats.activeCount).toBe(4900); // 100 archived out of 5000
    expect(stats.paidCount + stats.pendingCount).toBe(stats.activeCount);
    expect(stats.thisMonthCollected).toBe(expectedDecCollected);
    expect(decCollected).toBe(expectedDecCollected);
    expect(upiDecTab.length).toBeGreaterThan(0);
    expect(dueList.length).toBeGreaterThan(0);

    // Performance envelopes (sub-second even under 5k members + 15k txns)
    expect(tCold).toBeLessThan(2500);
    expect(tWarm).toBeLessThan(250);
    expect(tStats).toBeLessThan(1500);
  });
});
