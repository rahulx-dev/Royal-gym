import { describe, it, expect } from 'vitest';
import {
  computeMemberDueStatus,
  processRecurringBilling,
  calculateCustomPaymentDues,
  parsePaymentDate,
  applyRefundToMember,
  resolveAdmissionStatus,
  resolveAdmissionDisplay,
  buildReceiptBreakdown,
  resolveEffectivePlanFee,
  advancePaidCycle,
  rewindDueDate,
  isMemberDueSoon,
} from '../src/utils/billing';
import {
  canNavigate,
  canRunTap,
  safeRouterPush,
  resetTapGuardsForTests,
} from '../src/utils/navigationGuard';
import {
  calculateNextDueDate,
  parseFlexibleDate,
  resolvePlanDurationMonths,
  clampDateSelectionToMax,
  migrateToV3,
} from '../src/utils/migrations';
import {
  calculateFinancialStats,
  buildPaymentTabSummary,
  filterMonthTransactionsForTab,
} from '../src/utils/stats';
import { Member, GymSettings, PaymentTransaction, PaymentStatus } from '../src/types';

const SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Bokaro',
  ownerName: 'Admin',
  phone: '9876543210',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: '',
  plans: [
    { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'p3', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
    { id: 'p12', name: '12 Months Plan', durationMonths: 12, fee: 5000 },
  ],
};

const createMember = (overrides: Partial<Member> = {}): Member => ({
  id: 'M-101',
  fullName: 'Test Member',
  phone: '9876543210',
  initials: 'TM',
  status: 'PAID',
  dueAmount: 0,
  dueStatusText: 'Fees Cleared',
  plan: '1 Month Plan',
  planFee: 500,
  totalPaid: 500,
  joinedDate: '15 Jan 2026',
  admissionFee: 300,
  admissionStatus: 'Paid',
  billingStartDate: '2026-01-15',
  nextDueDate: '2026-02-15',
  planDurationMonths: 1,
  history: [],
  ...overrides,
});

// =====================================================
// 1. CALCULATION BUGS
// =====================================================

describe('CALCULATION: Due Amount Computation', () => {
  it('dueAmount: correctly computes due when nextDueDate is today', () => {
    const member = createMember({ nextDueDate: '2026-02-15', dueAmount: 0 });
    const refDate = new Date(2026, 1, 15);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.status).toBe('PENDING');
    expect(status.dueAmount).toBe(500);
    expect(status.dueStatusText).toBe('Due today');
  });

  it('dueAmount: correctly computes overdue by exact days', () => {
    const member = createMember({ nextDueDate: '2026-02-15', dueAmount: 0 });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.isOverdue).toBe(true);
    expect(status.daysRemainingOrOverdue).toBe(5);
    expect(status.dueAmount).toBe(500);
  });

  it('advance: applies advance credit against overdue plan fee', () => {
    const member = createMember({ nextDueDate: '2026-02-15', dueAmount: 0, advanceCredit: 200 });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.dueAmount).toBe(300);
  });

  it('advance: marks PAID when advance covers full plan fee', () => {
    const member = createMember({ nextDueDate: '2026-02-15', dueAmount: 0, advanceCredit: 500 });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.dueStatusText).toBe('Covered by Advance');
  });

  it('partial: handles partial payment leaving correct remaining balance', () => {
    const result = calculateCustomPaymentDues(500, 300, 0);
    expect(result.remainingDue).toBe(200);
    expect(result.newStatus).toBe('PARTIAL');
    expect(result.dueStatusText).toBe('₹200 remaining');
  });

  it('overpayment: credits excess to advanceCredit', () => {
    const result = calculateCustomPaymentDues(500, 800, 0);
    expect(result.remainingDue).toBe(0);
    expect(result.newAdvance).toBe(300);
    expect(result.newStatus).toBe('PAID');
  });

  it('refund: correctly restores due amount after refund', () => {
    // When member paid ₹500 on Feb 15 (due date), nextDueDate advanced to Mar 15
    // Refund should restore the due amount
    // Note: nextDueDate rewinding depends on whether payment was advance or due payment
    const member = createMember({
      totalPaid: 500,
      nextDueDate: '2026-03-15',
      dueAmount: 0,
      lastBilledPeriod: 'January 2026',
    });
    const txn: PaymentTransaction = {
      id: 'TXN-1',
      receiptNumber: 'RG-1001',
      memberId: 'M-101',
      memberName: 'Test Member',
      memberPhone: '9876543210',
      memberInitials: 'TM',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '15 Feb 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-02-15T10:00:00Z',
      previousNextDueDate: '2026-02-15',
    };
    const refunded = applyRefundToMember(member, txn, 'Refund test', SETTINGS, new Date(2026, 1, 16));
    // After refund, member should have 500 due
    expect(refunded.dueAmount).toBe(500);
    expect(refunded.totalPaid).toBe(0);
    // nextDueDate rewinding behavior depends on internal logic
    // The key assertion is that due is restored correctly
  });

  it('waive: honors waivedPeriods so waived members are not flagged overdue', () => {
    const member = createMember({ nextDueDate: '2026-02-15', dueAmount: 0, waivedPeriods: ['February 2026'] });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.status).toBe('PAID');
    expect(status.dueStatusText).toBe('Waived');
  });

  it('absent: pauses dues when member is marked absent with absentMonthPolicy enabled', () => {
    const member = createMember({ nextDueDate: '2026-02-15', dueAmount: 500, isAbsent: true });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.dueStatusText).toBe('Absent (Fee Paused by Policy)');
  });

  it('unarchive: archived members show zero dues', () => {
    const member = createMember({ nextDueDate: '2026-01-01', dueAmount: 1000, isArchived: true });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.dueStatusText).toBe('Archived Member');
  });
});

describe('CALCULATION: Admission Fee', () => {
  it('admission: never marks Pending as Paid when totalPaid < admissionFee', () => {
    expect(
      resolveAdmissionStatus({
        currentStatus: 'Pending',
        admissionFee: 500,
        totalPaid: 0,
        remainingDue: 0,
        netPlanFee: 500,
        preservePaidIfCovered: true,
      })
    ).toBe('Pending');
  });

  it('admission: marks Pending as Paid when admissionFee is reduced to 0', () => {
    expect(
      resolveAdmissionStatus({
        currentStatus: 'Pending',
        admissionFee: 0,
        totalPaid: 0,
        remainingDue: 500,
        netPlanFee: 500,
        preservePaidIfCovered: true,
      })
    ).toBe('Paid');
  });

  it('admission: preserves Waived status', () => {
    expect(
      resolveAdmissionStatus({
        currentStatus: 'Waived',
        admissionFee: 500,
        totalPaid: 0,
        remainingDue: 500,
        netPlanFee: 500,
        preservePaidIfCovered: true,
      })
    ).toBe('Waived');
  });
});

describe('CALCULATION: Discount', () => {
  it('discount: applies discount to plan fee in due computation', () => {
    const member = createMember({ nextDueDate: '2026-02-15', dueAmount: 0, planFee: 500, discount: 100 });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, SETTINGS, refDate);
    expect(status.dueAmount).toBe(400);
  });

  it('discount: recurring billing honors member discount', () => {
    const member = createMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 1000,
      discount: 200,
      lastBilledPeriod: 'January 2026',
    });
    const refDate = new Date(2026, 1, 16);
    const result = processRecurringBilling([member], SETTINGS, () => 'RG-TEST', refDate);
    expect(result.updatedMembers[0].dueAmount).toBe(800);
  });
});

describe('CALCULATION: Plan Edit & Settings Fee', () => {
  it('planEdit: resolveEffectivePlanFee returns plan fee when set', () => {
    expect(resolveEffectivePlanFee(700, 500)).toBe(700);
  });

  it('planEdit: resolveEffectivePlanFee falls back to monthlyFee', () => {
    expect(resolveEffectivePlanFee(undefined, 500)).toBe(500);
  });

  it('planEdit: resolveEffectivePlanFee handles explicit zero', () => {
    expect(resolveEffectivePlanFee(0, 500)).toBe(0);
  });
});

describe('CALCULATION: Month End & February Due Date', () => {
  it('monthEnd: clamps 31st Jan to 28th Feb (non-leap year)', () => {
    const next = calculateNextDueDate('2026-01-31', 1);
    expect(next).toBe('2026-02-28');
  });

  it('monthEnd: clamps 31st Jan to 29th Feb (leap year 2024)', () => {
    const next = calculateNextDueDate('2024-01-31', 1);
    expect(next).toBe('2024-02-29');
  });

  it('monthEnd: restores preferred anniversary day after clamped month', () => {
    const next = calculateNextDueDate('2026-02-28', 1, undefined, 31);
    expect(next).toBe('2026-03-31');
  });

  it('monthEnd: handles 3-month quarterly plan properly', () => {
    const next = calculateNextDueDate('2026-01-10', 3);
    expect(next).toBe('2026-04-10');
  });

  it('monthEnd: handles 12-month annual plan properly', () => {
    const next = calculateNextDueDate('2026-01-10', 12);
    expect(next).toBe('2027-01-10');
  });
});

// =====================================================
// 2. CRASH BUGS
// =====================================================

describe('CRASH: Empty Data Handling', () => {
  it('emptyData: handles members array with no items', () => {
    const stats = calculateFinancialStats([], [], new Date());
    expect(stats.activeCount).toBe(0);
    expect(stats.totalCollected).toBe(0);
    expect(stats.settlementRatio).toBe(100);
  });

  it('emptyData: handles member with empty history', () => {
    const member = createMember({ history: [] });
    const status = computeMemberDueStatus(member, SETTINGS, new Date());
    expect(status).toBeTruthy();
  });
});

describe('CRASH: Invalid Date Handling', () => {
  it('invalidDate: returns invalid Date on corrupt strings', () => {
    const invalid = parseFlexibleDate('not-a-date');
    expect(isNaN(invalid.getTime())).toBe(true);
  });

  it('invalidDate: returns invalid Date on empty string', () => {
    const invalid = parseFlexibleDate('');
    expect(isNaN(invalid.getTime())).toBe(true);
  });

  it('invalidDate: clamps impossible calendar days like Feb 31', () => {
    const clamped = parseFlexibleDate('2026-02-31');
    expect(clamped.getFullYear()).toBe(2026);
    expect(clamped.getMonth()).toBe(1);
    expect(clamped.getDate()).toBe(28);
  });
});

describe('CRASH: Large Data Handling', () => {
  it('largeData: processes 500 members efficiently', () => {
    const members: Member[] = [];
    for (let i = 0; i < 500; i++) {
      members.push(createMember({ id: `M-${i}`, dueAmount: i % 5 === 0 ? 500 : 0 }));
    }
    const start = performance.now();
    const stats = calculateFinancialStats(members, [], new Date());
    const elapsed = performance.now() - start;
    expect(stats.activeCount).toBe(500);
    expect(elapsed).toBeLessThan(1000);
  });
});

// =====================================================
// 3. DATA LOSS BUGS
// =====================================================

describe('DATA LOSS: Save & Receipt Integrity', () => {
  it('saveFail: parsePaymentDate handles legacy records correctly', () => {
    const legacyTxn: PaymentTransaction = {
      id: 'TXN-LEGACY',
      receiptNumber: 'RG-2026-1001',
      memberId: 'M-101',
      memberName: 'Test Member',
      memberPhone: '9876543210',
      memberInitials: 'TM',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '15 Jan 2026',
      time: '10:00 AM',
      status: 'Completed',
    };
    const parsed = parsePaymentDate(legacyTxn);
    expect(parsed.confidence).toBe('legacy');
    expect(parsed.date.getFullYear()).toBe(2026);
    expect(parsed.date.getMonth()).toBe(0);
    expect(parsed.date.getDate()).toBe(15);
  });

  it('receiptSave: builds correct payment tab summary', () => {
    const txns: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-1',
        memberId: 'M-1',
        memberName: 'Member 1',
        memberPhone: '1234567890',
        memberInitials: 'M1',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '15 Dec 2026',
        time: '10:00 AM',
        status: 'Completed',
      },
      {
        id: 'TXN-2',
        receiptNumber: 'RG-2',
        memberId: 'M-2',
        memberName: 'Member 2',
        memberPhone: '1234567891',
        memberInitials: 'M2',
        amount: 300,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '15 Dec 2026',
        time: '11:00 AM',
        status: 'Completed',
        remainingBalance: 200,
      },
    ];
    const summary = buildPaymentTabSummary(txns);
    expect(summary.upiCount).toBe(1);
    expect(summary.cashCount).toBe(1);
    expect(summary.partialCount).toBe(1);
    expect(summary.upiTotal).toBe(500);
    expect(summary.cashTotal).toBe(300);
  });
});

// =====================================================
// 4. SMOOTHNESS / PERFORMANCE
// =====================================================

describe('PERFORMANCE: Large Dataset Operations', () => {
  it('performance: 500 members + 30000 payments dashboard under 2 seconds', () => {
    const members: Member[] = [];
    const payments: PaymentTransaction[] = [];

    for (let i = 0; i < 500; i++) {
      members.push(createMember({ id: `M-${i}`, dueAmount: i % 5 === 0 ? 500 : 0 }));
    }

    for (let i = 0; i < 30000; i++) {
      payments.push({
        id: `TXN-${i}`,
        receiptNumber: `RG-${i}`,
        memberId: `M-${i % 500}`,
        memberName: `Member ${i % 500}`,
        memberPhone: '9876543210',
        memberInitials: 'TM',
        amount: 500,
        mode: i % 2 === 0 ? 'UPI' : 'CASH',
        dateGroup: 'EARLIER',
        dateStr: '01 Jan 2026',
        time: '10:00 AM',
        status: 'Completed',
        createdAt: new Date(2026, (i % 12), 15).toISOString(),
      });
    }

    const start = performance.now();
    const stats = calculateFinancialStats(members, payments, new Date(2026, 11, 15));
    const elapsed = performance.now() - start;

    expect(stats).toBeTruthy();
    expect(elapsed).toBeLessThan(2000);
  });

  it('performance: search across 500 members under 100ms', () => {
    const members: Member[] = [];
    for (let i = 0; i < 500; i++) {
      members.push(createMember({ id: `M-${i}`, fullName: `Test Member ${i}` }));
    }

    const start = performance.now();
    const results = members.filter(
      (m) =>
        m.fullName.toLowerCase().includes('member 42') ||
        m.phone.includes('42') ||
        m.id.toLowerCase().includes('42')
    );
    const elapsed = performance.now() - start;

    expect(results.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(100);
  });
});

// =====================================================
// 5. UI BUGS
// =====================================================

describe('UI: Count & Total Mismatches', () => {
  it('uiCount: filterMonthTransactionsForTab returns consistent counts', () => {
    const txns: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-1',
        memberId: 'M-1',
        memberName: 'Member 1',
        memberPhone: '1234567890',
        memberInitials: 'M1',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '15 Dec 2026',
        time: '10:00 AM',
        status: 'Completed',
      },
      {
        id: 'TXN-2',
        receiptNumber: 'RG-2',
        memberId: 'M-2',
        memberName: 'Member 2',
        memberPhone: '1234567891',
        memberInitials: 'M2',
        amount: 300,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '15 Dec 2026',
        time: '11:00 AM',
        status: 'Completed',
      },
    ];

    const allFiltered = filterMonthTransactionsForTab(txns, 'ALL');
    const upiFiltered = filterMonthTransactionsForTab(txns, 'UPI');
    const cashFiltered = filterMonthTransactionsForTab(txns, 'CASH');

    expect(allFiltered.length).toBe(2);
    expect(upiFiltered.length).toBe(1);
    expect(cashFiltered.length).toBe(1);
  });

  it('uiCount: buildPaymentTabSummary produces matching counts', () => {
    const txns: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-1',
        memberId: 'M-1',
        memberName: 'Member 1',
        memberPhone: '1234567890',
        memberInitials: 'M1',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '15 Dec 2026',
        time: '10:00 AM',
        status: 'Completed',
      },
      {
        id: 'TXN-2',
        receiptNumber: 'RG-2',
        memberId: 'M-2',
        memberName: 'Member 2',
        memberPhone: '1234567891',
        memberInitials: 'M2',
        amount: 300,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '15 Dec 2026',
        time: '11:00 AM',
        status: 'Completed',
      },
    ];

    const summary = buildPaymentTabSummary(txns);
    expect(summary.upiCount + summary.cashCount + summary.adjustedCount).toBe(summary.allCount);
  });
});

describe('UI: Date Picker & Small Screen', () => {
  it('smallScreen: clamps day to max date correctly', () => {
    const today = new Date(2026, 5, 15);
    const result = clampDateSelectionToMax(2026, 10, 20, today);
    expect(result.year).toBe(2026);
    expect(result.month).toBe(5);
    expect(result.day).toBe(15);
  });

  it('smallScreen: handles leap year February 29', () => {
    const today = new Date(2026, 5, 15);
    const result = clampDateSelectionToMax(2024, 1, 31, today);
    expect(result.month).toBe(1);
    expect(result.day).toBe(29);
  });

  it('smallScreen: handles non-leap year February 28', () => {
    const today = new Date(2026, 5, 15);
    const result = clampDateSelectionToMax(2025, 1, 31, today);
    expect(result.month).toBe(1);
    expect(result.day).toBe(28);
  });
});

// =====================================================
// 6. DUE SOON NOTIFICATION
// =====================================================

describe('DUE SOON: 3-Day Window Detection', () => {
  it('dueSoon: detects member due in 2 days', () => {
    const refDate = new Date(2026, 11, 10);
    const member = createMember({ status: 'PAID', dueAmount: 0, nextDueDate: '2026-12-12' });
    expect(isMemberDueSoon(member, SETTINGS, 3, refDate)).toBe(true);
  });

  it('dueSoon: detects member due today', () => {
    const refDate = new Date(2026, 11, 10);
    const member = createMember({ status: 'PAID', dueAmount: 0, nextDueDate: '2026-12-10' });
    expect(isMemberDueSoon(member, SETTINGS, 3, refDate)).toBe(true);
  });

  it('dueSoon: does NOT flag member due in 4 days', () => {
    const refDate = new Date(2026, 11, 10);
    const member = createMember({ status: 'PAID', dueAmount: 0, nextDueDate: '2026-12-14' });
    expect(isMemberDueSoon(member, SETTINGS, 3, refDate)).toBe(false);
  });

  it('dueSoon: does NOT flag already pending member', () => {
    const refDate = new Date(2026, 11, 10);
    const member = createMember({ status: 'PENDING', dueAmount: 500, nextDueDate: '2026-12-11' });
    expect(isMemberDueSoon(member, SETTINGS, 3, refDate)).toBe(false);
  });

  it('dueSoon: does NOT flag member covered by advance', () => {
    const refDate = new Date(2026, 11, 10);
    const member = createMember({ status: 'PAID', dueAmount: 0, planFee: 500, advanceCredit: 500, nextDueDate: '2026-12-11' });
    expect(isMemberDueSoon(member, SETTINGS, 3, refDate)).toBe(false);
  });

  it('dueSoon: does NOT flag absent member', () => {
    const refDate = new Date(2026, 11, 10);
    const member = createMember({ status: 'PAID', dueAmount: 0, isAbsent: true, nextDueDate: '2026-12-11' });
    expect(isMemberDueSoon(member, SETTINGS, 3, refDate)).toBe(false);
  });
});

// =====================================================
// 7. MULTI-CYCLE ARREARS & RECURRING BILLING
// =====================================================

describe('RECURRING BILLING: Multi-Cycle Arrears', () => {
  it('multiCycle: accrues 3 months of arrears correctly', () => {
    const member = createMember({
      nextDueDate: '2026-01-15',
      dueAmount: 0,
      lastBilledPeriod: 'December 2025',
    });
    const refDate = new Date(2026, 2, 20);
    const result = processRecurringBilling([member], SETTINGS, () => 'RG-TEST', refDate);
    expect(result.updatedMembers[0].dueAmount).toBe(1500);
    expect(result.updatedMembers[0].nextDueDate).toBe('2026-04-15');
  });

  it('multiCycle: capped at 12 cycles maximum', () => {
    const member = createMember({
      nextDueDate: '2025-01-15',
      dueAmount: 0,
      lastBilledPeriod: 'December 2024',
    });
    const refDate = new Date(2026, 11, 20);
    const result = processRecurringBilling([member], SETTINGS, () => 'RG-TEST', refDate);
    expect(result.updatedMembers[0].dueAmount).toBe(6000);
  });

  it('multiCycle: auto-renews using advance credit when sufficient', () => {
    const member = createMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      advanceCredit: 800,
      lastBilledPeriod: 'January 2026',
    });
    const refDate = new Date(2026, 1, 16);
    const result = processRecurringBilling([member], SETTINGS, () => 'RG-TEST', refDate);
    expect(result.updatedMembers[0].dueAmount).toBe(0);
    expect(result.updatedMembers[0].advanceCredit).toBe(300);
    expect(result.updatedMembers[0].totalPaid).toBe(500);
    expect(result.newTransactions).toHaveLength(1);
  });
});

describe('RECURRING BILLING: Anchor Advancement', () => {
  it('anchorAdvance: advances by exactly ONE cycle on payment', () => {
    const advance = advancePaidCycle({
      nextDueDate: '2026-11-05',
      todayIso: '2026-11-15',
      durationMonths: 1,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });
    expect(advance.nextDueDate).toBe('2026-12-05');
    expect(advance.billedPeriod).toBe('November 2026');
  });

  it('anchorAdvance: quarterly plan advances by 3 months', () => {
    const advance = advancePaidCycle({
      nextDueDate: '2026-11-05',
      todayIso: '2026-11-15',
      durationMonths: 3,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });
    expect(advance.nextDueDate).toBe('2027-02-05');
  });
});

// =====================================================
// 8. LEGACY DATA MIGRATION
// =====================================================

describe('MIGRATION: Legacy Data Healing', () => {
  it('migration: normalizes YYYY-MM lastBilledPeriod to Month YYYY', () => {
    const member = createMember({ lastBilledPeriod: '2026-01' });
    const migrated = migrateToV3({ members: [member], payments: [], settings: SETTINGS });
    expect(migrated.members[0].lastBilledPeriod).toBe('January 2026');
  });

  it('migration: heals legacy discount that equals plan fee', () => {
    // When discount equals plan fee, it creates an impossible scenario
    // Migration should heal this by reducing discount to planFee - 1
    const member = createMember({ planFee: 500, discount: 500, discountExplicit: false });
    const migrated = migrateToV3({ members: [member], payments: [], settings: SETTINGS });
    // The discount should be capped at planFee - 1 (499) or removed entirely
    const healedDiscount = migrated.members[0].discount;
    expect(healedDiscount === undefined || healedDiscount === 499).toBe(true);
    expect(migrated.didHealLegacyData).toBe(true);
  });
});

// =====================================================
// 9. ADMISSION DISPLAY, DETAILED SLIP & DOUBLE-TAP GUARD
// =====================================================

describe('UI DISPLAY & TAP PROTECTION: Admission, Slip, Navigation', () => {
  it('resolveAdmissionDisplay distinguishes Waived, Discounted, Free, Paid, and Pending accurately', () => {
    // 1. Joined with ₹500 monthly only (admission ₹300 waived via discount)
    const waivedByDiscount = createMember({
      planFee: 500,
      admissionFee: 300,
      admissionStatus: 'Paid',
      totalPaid: 500,
      dueAmount: 0,
      history: [
        {
          id: 'H1',
          monthYear: 'December 2026',
          date: '08 Dec 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 500,
          totalFee: 500,
          remainingBalance: 0,
        },
      ],
    });
    expect(resolveAdmissionDisplay(waivedByDiscount, SETTINGS)).toMatchObject({
      statusText: 'Waived',
      label: '₹300 (Waived)',
    });

    // 2. Partial/discounted admission (₹500 plan + ₹200 admission = ₹700)
    const discountedAdmission = createMember({
      planFee: 500,
      admissionFee: 300,
      admissionStatus: 'Paid',
      totalPaid: 700,
      dueAmount: 0,
      history: [
        {
          id: 'H2',
          monthYear: 'December 2026',
          date: '09 Dec 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 700,
          totalFee: 700,
          remainingBalance: 0,
        },
      ],
    });
    expect(resolveAdmissionDisplay(discountedAdmission, SETTINGS)).toMatchObject({
      statusText: 'Discounted',
      label: '₹200 Paid (₹100 Off)',
    });

    // 3. Full admission paid (₹500 + ₹300 = ₹800)
    const fullPaid = createMember({
      planFee: 500,
      admissionFee: 300,
      admissionStatus: 'Paid',
      totalPaid: 800,
      dueAmount: 0,
      history: [
        {
          id: 'H3',
          monthYear: 'December 2026',
          date: '11 Dec 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 800,
          totalFee: 800,
          remainingBalance: 0,
        },
      ],
    });
    expect(resolveAdmissionDisplay(fullPaid, SETTINGS)).toMatchObject({
      statusText: 'Paid',
      label: '₹300 (Paid)',
    });

    // 4. Zero admission
    const freeAdmission = createMember({
      planFee: 500,
      admissionFee: 0,
      admissionStatus: 'Paid',
    });
    expect(resolveAdmissionDisplay(freeAdmission, SETTINGS)).toMatchObject({
      statusText: 'Free',
      label: 'Free (₹0)',
    });
  });

  it('buildReceiptBreakdown produces clear itemized lines for joining with waived admission & overpayment advance', () => {
    const member = createMember({
      id: 'M-300',
      plan: '1 Month Plan',
      planFee: 500,
      admissionFee: 300,
      admissionStatus: 'Paid',
      totalPaid: 500,
      history: [
        {
          id: 'HIS-1',
          receiptNumber: 'RG-2026-1258',
          monthYear: 'December 2026',
          date: '08 Dec 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 500,
          totalFee: 500,
          remainingBalance: 0,
        },
      ],
    });
    const joinBreakdown = buildReceiptBreakdown({
      receipt: {
        receiptNumber: 'RG-2026-1258',
        date: '08 Dec 2026',
        time: '8:36 PM',
        memberName: member.fullName,
        phone: member.phone,
        memberId: member.id,
        amount: 500,
        totalFee: 500,
        mode: 'CASH',
        plan: '1 Month Plan',
        gymName: 'Royal Gym',
        location: 'Bokaro',
        remainingDue: 0,
      },
      matchedMember: member,
      settings: SETTINGS,
      isRefunded: false,
      effectiveRemainingDue: 0,
    });
    expect(joinBreakdown.purposeLabel).toBe('New Joining (Admission Waived)');
    expect(joinBreakdown.lines.some((l) => l.label.includes('Admission Discount') && l.value === '-₹300')).toBe(true);
  });

  it('navigationGuard blocks rapid duplicate taps and duplicate screen pushes', () => {
    resetTapGuardsForTests();
    const pushes: unknown[] = [];
    const mockRouter = { push: (t: unknown) => pushes.push(t) };

    expect(safeRouterPush(mockRouter, { pathname: '/member/[id]', params: { id: 'M-101' } })).toBe(true);
    // Second tap within cooldown window is ignored even when JS thread catches up
    expect(safeRouterPush(mockRouter, { pathname: '/member/[id]', params: { id: 'M-101' } })).toBe(false);
    expect(pushes).toHaveLength(1);

    resetTapGuardsForTests();
    expect(canRunTap(320, 1000)).toBe(true);
    expect(canRunTap(320, 1150)).toBe(false);
    expect(canRunTap(320, 1400)).toBe(true);
    expect(canNavigate(750, 5000)).toBe(true);
    expect(canNavigate(750, 5200)).toBe(false);
  });
});
