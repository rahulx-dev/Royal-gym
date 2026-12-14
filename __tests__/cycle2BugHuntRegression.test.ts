import { describe, it, expect } from 'vitest';
import { migrateToV3 } from '../src/utils/migrations';
import {
  processRecurringBilling,
  buildReceiptFromHistoryItem,
  buildEditablePlanOptions,
} from '../src/utils/billing';
import {
  filterMonthTransactionsForTab,
  computeDueMembersForStatementMonth,
  computeSelectedMonthBadges,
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

describe('Cycle 2 Bug Hunt Reproduction', () => {
  it('Bug 2A: cross-year rewind in migrateToV3 rewinds 2027-01-27 back to 2026-12-27 for M-212', () => {
    const member: Member = {
      id: 'M-212',
      fullName: 'Sample Member 5',
      phone: '9693264331',
      initials: 'BK',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Advance: ₹100',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 1000,
      joinedDate: '27 Oct 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      discount: 300,
      advanceCredit: 100,
      billingStartDate: '2026-11-27',
      nextDueDate: '2027-01-27',
      planDurationMonths: 1,
      lastBilledPeriod: 'December 2026',
      history: [
        {
          id: 'HIS-DEC-212',
          monthYear: 'December 2026',
          date: '01 Dec 2026',
          status: 'Cleared',
          details: '1 Month Plan fee settled',
          amount: 500,
          receiptNumber: 'RG-2026-1229',
          mode: 'UPI',
          totalFee: 200,
          remainingBalance: 0,
          planName: '1 Month Plan',
        },
        {
          id: 'HIS-NOV-212',
          monthYear: 'November 2026',
          date: '05 Nov 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 500,
          receiptNumber: 'RG-2026-1112',
          mode: 'UPI',
          totalFee: 500,
          remainingBalance: 0,
          planName: '1 Month Plan',
        },
      ],
    };

    const payments: PaymentTransaction[] = [
      {
        id: 'TXN-DEC-212',
        receiptNumber: 'RG-2026-1229',
        memberId: 'M-212',
        memberName: 'Sample Member 5',
        memberPhone: '9693264331',
        memberInitials: 'BK',
        amount: 500,
        totalFee: 200,
        mode: 'UPI',
        planName: '1 Month Plan',
        periodLabel: 'Dec 2026',
        dateGroup: 'TODAY',
        dateStr: '01 Dec 2026',
        time: '6:28 PM',
        status: 'Completed',
        remainingBalance: 0,
        previousNextDueDate: '2026-12-27',
      },
      {
        id: 'TXN-NOV-212',
        receiptNumber: 'RG-2026-1112',
        memberId: 'M-212',
        memberName: 'Sample Member 5',
        memberPhone: '9693264331',
        memberInitials: 'BK',
        amount: 500,
        totalFee: 500,
        mode: 'UPI',
        planName: '1 Month Plan',
        periodLabel: 'Nov 2026',
        dateGroup: 'TODAY',
        dateStr: '05 Nov 2026',
        time: '9:46 AM',
        status: 'Completed',
        remainingBalance: 0,
      },
    ];

    const migrated = migrateToV3({
      version: '3.0',
      members: [member],
      payments,
      settings: baseSettings,
    });

    const healed = migrated.members[0];
    expect(healed.discount).toBeUndefined();
    expect(healed.advanceCredit).toBeUndefined();
    expect(healed.nextDueDate).toBe('2026-12-27');
    expect(migrated.payments[0].totalFee).toBe(500);

    // Bug 2D: When 27 Dec 2026 arrives, M-212 MUST be billed ₹500 for the Dec 27 cycle
    // (must NOT stay stuck with lastBilledPeriod='December 2026' from the Dec 01 payment for Nov-Dec)
    const dec27Billing = processRecurringBilling(
      [healed],
      baseSettings,
      () => 'RG-2026-1300',
      new Date('2026-12-27T10:00:00')
    );
    expect(dec27Billing.updatedMembers[0].dueAmount).toBe(500);
    expect(dec27Billing.updatedMembers[0].nextDueDate).toBe('2027-01-27');
  });

  it('Bug 2B-1: filterMonthTransactionsForTab excludes Refunded & Advance Credit txns from UPI/CASH tabs to match badge counts', () => {
    const txns: PaymentTransaction[] = [
      {
        id: 'T1',
        receiptNumber: 'RG-1',
        memberId: 'M-1',
        memberName: 'A',
        memberPhone: '9876543210',
        memberInitials: 'A',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '01 Dec 2026',
        time: '10:00 AM',
        status: 'Completed',
      },
      {
        id: 'T2',
        receiptNumber: 'RG-2',
        memberId: 'M-2',
        memberName: 'B',
        memberPhone: '9876543211',
        memberInitials: 'B',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '02 Dec 2026',
        time: '11:00 AM',
        status: 'Refunded',
      },
      {
        id: 'T3',
        receiptNumber: 'RG-3',
        memberId: 'M-3',
        memberName: 'C',
        memberPhone: '9876543212',
        memberInitials: 'C',
        amount: 500,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '03 Dec 2026',
        time: '12:00 PM',
        status: 'Refunded',
      },
    ];

    expect(filterMonthTransactionsForTab(txns, 'ALL')).toHaveLength(3);
    expect(filterMonthTransactionsForTab(txns, 'UPI').map((t) => t.id)).toEqual(['T1']);
    expect(filterMonthTransactionsForTab(txns, 'CASH')).toHaveLength(0);
  });

  it('Bug 2B-2: computeDueMembersForStatementMonth does NOT leak initial Admission Fee into past-month recurring dues', () => {
    const member: Member = {
      id: 'M-PAST',
      fullName: 'Old Joiner',
      phone: '9876543210',
      initials: 'OJ',
      status: 'PENDING',
      dueAmount: 500,
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 800,
      joinedDate: '01 Oct 2026',
      billingStartDate: '2026-10-01',
      nextDueDate: '2026-11-01',
      admissionFee: 300,
      admissionStatus: 'Paid',
      history: [
        {
          id: 'H-OCT',
          monthYear: 'October 2026',
          date: '01 Oct 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 800,
          totalFee: 800,
          remainingBalance: 0,
        },
      ],
    };

    const dues = computeDueMembersForStatementMonth({
      members: [member],
      paidByMemberMap: new Map(),
      isCurrentMonth: false,
      targetDate: new Date(2026, 10, 1), // November 2026
      displayMonthString: 'November 2026',
    });

    expect(dues).toHaveLength(1);
    expect(dues[0].dueAmount).toBe(500);
  });

  it('Bug 2B-3: computeSelectedMonthBadges computes growth & outstanding rates for the selected past month', () => {
    const txns: PaymentTransaction[] = [
      {
        id: 'T-OCT',
        receiptNumber: 'RG-10',
        memberId: 'M-1',
        memberName: 'A',
        memberPhone: '',
        memberInitials: 'A',
        amount: 1000,
        mode: 'UPI',
        dateGroup: 'EARLIER',
        dateStr: '05 Oct 2026',
        time: '10:00 AM',
        status: 'Completed',
        createdAt: '2026-10-05T10:00:00.000Z',
      },
      {
        id: 'T-NOV',
        receiptNumber: 'RG-11',
        memberId: 'M-1',
        memberName: 'A',
        memberPhone: '',
        memberInitials: 'A',
        amount: 1500,
        mode: 'UPI',
        dateGroup: 'EARLIER',
        dateStr: '05 Nov 2026',
        time: '10:00 AM',
        status: 'Completed',
        createdAt: '2026-11-05T10:00:00.000Z',
      },
    ];

    const badges = computeSelectedMonthBadges({
      payments: txns,
      targetDate: new Date(2026, 10, 1), // November 2026
      monthTotalCollected: 1500,
      totalOutstandingDues: 500,
    });

    expect(badges.collectionGrowthPct).toBe(50); // 1000 -> 1500 = +50%
    expect(badges.outstandingRatePct).toBe(25); // 500 / 2000 = 25%
  });

  it('Bug 2C: buildReceiptFromHistoryItem preserves Pending unpaid status and builds legacy plan options cleanly', () => {
    const member: Member = {
      id: 'M-REC',
      fullName: 'Receipt Check',
      phone: '9876543210',
      initials: 'RC',
      status: 'PENDING',
      dueAmount: 500,
      dueStatusText: 'Due ₹500',
      plan: 'Legacy VIP Plan',
      planFee: 750,
      totalPaid: 0,
      joinedDate: '01 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      history: [],
    };

    const receipt = buildReceiptFromHistoryItem({
      item: {
        id: 'H-PEND',
        monthYear: 'December 2026',
        date: '01 Dec 2026',
        status: 'Pending',
        details: 'Plan Fee Accrued',
        amount: 500, // legacy buggy pending slip with non-zero amount & undefined remainingBalance
        totalFee: 500,
      },
      member,
      settings: baseSettings,
      payments: [],
    });

    expect(receipt.amount).toBe(0);
    expect(receipt.remainingDue).toBe(500);
    expect(receipt.totalFee).toBe(500);

    const options = buildEditablePlanOptions(member, baseSettings.plans, baseSettings);
    expect(options[0].name).toBe('Legacy VIP Plan');
    expect(options[0].fee).toBe(750);
  });

  it('Universal migration: auto-cleans one-time joining discount for zero-admission gyms & Pay-Later signups of any fee structure', () => {
    const zeroAdmMember: Member = {
      id: 'M-ZERO-ADM',
      fullName: 'Other Gym Member',
      phone: '9876543210',
      initials: 'OG',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 1000,
      totalPaid: 800,
      joinedDate: '01 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      discount: 200,
      billingStartDate: '2026-12-01',
      nextDueDate: '2027-01-01',
      history: [],
    };
    const zeroAdmTxn: PaymentTransaction = {
      id: 'TXN-ZERO-ADM',
      receiptNumber: 'RG-501',
      memberId: 'M-ZERO-ADM',
      memberName: 'Other Gym Member',
      memberPhone: '9876543210',
      memberInitials: 'OG',
      amount: 800,
      totalFee: 800,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '01 Dec 2026',
      time: '10:00 AM',
      status: 'Completed',
    };

    const payLaterMember: Member = {
      id: 'M-PAYLATER-DISC',
      fullName: 'Pay Later Member',
      phone: '9876543211',
      initials: 'PL',
      status: 'PENDING',
      dueAmount: 1200, // 1000 plan + 500 adm - 300 one-time discount
      dueStatusText: 'Due ₹1,200',
      plan: '1 Month Plan',
      planFee: 1000,
      totalPaid: 0,
      joinedDate: '01 Dec 2026',
      admissionFee: 500,
      admissionStatus: 'Pending',
      discount: 300,
      billingStartDate: '2026-12-01',
      nextDueDate: '2027-01-01',
      history: [],
    };

    const migrated = migrateToV3({
      members: [zeroAdmMember, payLaterMember],
      payments: [zeroAdmTxn],
      settings: baseSettings,
    });

    expect(migrated.didHealLegacyData).toBe(true);
    expect(migrated.members[0].discount).toBeUndefined();
    expect(migrated.members[1].discount).toBeUndefined();
    // Pay-Later member keeps their initial ₹1,200 joining total while clearing future recurring discount
    expect(migrated.members[1].dueAmount).toBe(1200);
  });
});
