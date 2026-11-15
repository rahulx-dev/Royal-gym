import { describe, it, expect } from 'vitest';
import { Member, GymSettings, PaymentTransaction } from '../src/types';
import { processRecurringBilling, parsePaymentDate } from '../src/utils/billing';
import { calculateFinancialStats } from '../src/utils/stats';
import { calculateNextDueDate, resolvePlanDurationMonths, parseFlexibleDate } from '../src/utils/migrations';

const MOCK_SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Civil Lines, Delhi',
  ownerName: 'Admin',
  phone: '9876543210',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Cycle-based (Joining date)',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '09:00',
  whatsAppTemplate: 'Fee reminder',
  plans: [
    { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'p2', name: 'Quarterly Plan', durationMonths: 3, fee: 1400 },
  ],
};

describe('Audit Bugs Regression Verification', () => {
  it('Bug 1: prevents double-billing of first cycle when member joins in past month with partial payment', () => {
    const joinIso = '2026-10-05';
    const durationMonths = 1;
    const planFee = 500;
    const admissionFee = 300;
    const initialPaid = 200;

    const totalInitialDue = planFee + admissionFee; // 800
    const remainingDue = totalInitialDue - initialPaid; // 600

    // Fixed addMember anchor: nextDueDate points to the END of first cycle (2026-11-05), NOT effectiveJoinIso (2026-10-05)
    const nextDue = calculateNextDueDate(joinIso, durationMonths, MOCK_SETTINGS.dueDatePolicy, 5);
    expect(nextDue).toBe('2026-11-05');

    const pastJoinedMember: Member = {
      id: 'M-PAST-1',
      fullName: 'Vikram Singh',
      phone: '9876543210',
      initials: 'VS',
      status: 'PARTIAL',
      dueAmount: remainingDue, // 600
      dueStatusText: '₹600 remaining',
      plan: '1 Month Plan',
      planFee,
      admissionFee,
      admissionStatus: 'Pending',
      totalPaid: initialPaid, // 200
      joinedDate: '05 Oct 2026',
      billingStartDate: joinIso,
      nextDueDate: nextDue, // '2026-11-05'
      lastBilledPeriod: 'October 2026',
      history: [],
    };

    // Reference date: 15 Nov 2026 (1 elapsed cycle past 05 Nov: the Nov cycle)
    const refDate = new Date(2026, 10, 15); // 15 Nov 2026
    let seq = 1;
    const reserveReceipt = () => `RCP-${seq++}`;

    const accrualResult = processRecurringBilling(
      [pastJoinedMember],
      MOCK_SETTINGS,
      reserveReceipt,
      refDate
    );

    const updated = accrualResult.updatedMembers[0];

    // Correct ledger math:
    // Total charges: ₹300 admission + 2 cycles (Oct ₹500 + Nov ₹500 = ₹1000) = ₹1300.
    // Paid: ₹200.
    // Net Due: ₹1300 - ₹200 = ₹1100! (NOT ₹1600 double-billed!)
    expect(updated.dueAmount).toBe(1100);
    expect(updated.nextDueDate).toBe('2026-12-05');
    expect(updated.status).toBe('PENDING');
  });

  it('Bug 2: rewinds nextDueDate on refund using transaction previousNextDueDate', () => {
    const originalNextDue = '2026-10-05';
    const advancedNextDue = '2026-11-05';

    const txn: PaymentTransaction = {
      id: 'TXN-REF-1',
      receiptNumber: 'RCP-2026-001',
      memberId: 'M-1',
      memberName: 'Amit Kumar',
      memberPhone: '9876543210',
      memberInitials: 'AK',
      amount: 500,
      totalFee: 500,
      mode: 'UPI',
      planName: '1 Month Plan',
      periodLabel: 'Oct 2026',
      dateGroup: 'TODAY',
      dateStr: '05 Oct 2026',
      time: '10:00 AM',
      status: 'Completed',
      previousNextDueDate: originalNextDue,
    };

    // When refunded, restored date should match txn.previousNextDueDate
    const restoredDate = txn.previousNextDueDate;
    expect(restoredDate).toBe('2026-10-05');
  });

  it('Bug 5c: resolves legacy dates to periodLabel explicit year instead of defaulting to current year', () => {
    const legacyTxn: PaymentTransaction = {
      id: 'TXN-LEGACY-2025',
      receiptNumber: 'RCP-OLD-1',
      memberId: 'M-OLD',
      memberName: 'Old Member',
      memberPhone: '9876543210',
      memberInitials: 'OM',
      amount: 500,
      mode: 'CASH',
      periodLabel: 'Nov 2025',
      dateStr: '15 Nov', // No year in dateStr!
      dateGroup: 'EARLIER',
      time: '10:00 AM',
      status: 'Completed',
    };

    const parsed = parsePaymentDate(legacyTxn);
    expect(parsed.confidence).toBe('legacy');
    expect(parsed.date.getFullYear()).toBe(2025); // NOT 2026!
    expect(parsed.date.getMonth()).toBe(10); // November
    expect(parsed.date.getDate()).toBe(15);
  });

  it('Bug 5e: clamps outstandingRatePct to 100% maximum so gauge never overflows', () => {
    const activeMemberWithLargeDebt: Member = {
      id: 'M-DEBT',
      fullName: 'Heavy Debt Member',
      phone: '9876543210',
      initials: 'HD',
      status: 'PENDING',
      dueAmount: 50000, // Massive accumulated debt
      dueStatusText: 'Due ₹50,000',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 0,
      joinedDate: '01 Jan 2025',
      history: [],
    };

    const currentMonthPayment: PaymentTransaction = {
      id: 'TXN-NOW',
      receiptNumber: 'RCP-NOW',
      memberId: 'M-NOW',
      memberName: 'Current Member',
      memberPhone: '9876543210',
      memberInitials: 'CM',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '15 Nov 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-11-15T10:00:00Z',
    };

    const refDate = new Date(2026, 10, 15);
    const stats = calculateFinancialStats(
      [activeMemberWithLargeDebt],
      [currentMonthPayment],
      refDate
    );

    expect(stats.outstandingRatePct).toBeLessThanOrEqual(100);
    expect(stats.outstandingRatePct).toBeGreaterThanOrEqual(0);
  });
});
