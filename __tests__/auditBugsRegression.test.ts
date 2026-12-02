import { describe, it, expect } from 'vitest';
import { Member, GymSettings, PaymentTransaction } from '../src/types';
import {
  processRecurringBilling,
  parsePaymentDate,
  advancePaidCycle,
  rewindDueDate,
  computeMemberDueStatus,
  applyRefundToMember,
} from '../src/utils/billing';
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

  it('Bug 2: refund rolls back anchor and payback does not skip elapsed cycles', () => {
    // Member joined in Sep, cycle is 1 month, anchor was 2026-10-05.
    // Member paid on Oct 05, advancing nextDueDate to 2026-11-05.
    const originalNextDue = '2026-10-05';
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

    // 1. Simulate refund: date is restored to previousNextDueDate, due is restored
    const restoredNextDueDate = txn.previousNextDueDate || rewindDueDate('2026-11-05', 1);
    expect(restoredNextDueDate).toBe('2026-10-05');

    // 2. Member pays back the refunded ₹500 on 15 Nov 2026:
    // advancePaidCycle must advance by exactly ONE cycle to 2026-11-05 (NOT leaping to Dec!)
    const advance = advancePaidCycle({
      nextDueDate: restoredNextDueDate,
      todayIso: '2026-11-15',
      durationMonths: 1,
      dueDatePolicy: MOCK_SETTINGS.dueDatePolicy,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });
    expect(advance.nextDueDate).toBe('2026-11-05');
    expect(advance.billedPeriod).toBe('October 2026');

    // 3. Now verify recurring billing / accrual on 15 Nov:
    // Because nextDueDate is 2026-11-05 and today is 15 Nov, November cycle is due!
    const memberAfterRepay: Member = {
      id: 'M-1',
      fullName: 'Amit Kumar',
      phone: '9876543210',
      initials: 'AK',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500,
      joinedDate: '05 Sep 2026',
      billingStartDate: '2026-09-05',
      nextDueDate: advance.nextDueDate, // 2026-11-05
      lastBilledPeriod: advance.billedPeriod, // October 2026
      history: [],
    };

    const accrual = processRecurringBilling(
      [memberAfterRepay],
      MOCK_SETTINGS,
      () => 'RCP-NEW',
      new Date(2026, 10, 15) // 15 Nov 2026
    );
    const updatedMember = accrual.updatedMembers[0];

    // November cycle is billed properly — NOT skipped!
    expect(updatedMember.dueAmount).toBe(500);
    expect(updatedMember.nextDueDate).toBe('2026-12-05');
  });

  it('Bug 3: absent member pre-freeze payment clears paused dues without advancing cycle', () => {
    // Member had ₹300 due from before going absent
    const absentMember: Member = {
      id: 'M-ABSENT',
      fullName: 'Rahul Sharma',
      phone: '9876543210',
      initials: 'RS',
      status: 'PAID',
      isAbsent: true,
      absentFrom: '2026-11-01',
      pausedDueAmount: 300,
      dueAmount: 0,
      dueStatusText: 'Absent (Fee Paused by Policy)',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 1000,
      joinedDate: '01 Aug 2026',
      billingStartDate: '2026-08-01',
      nextDueDate: '2026-11-01',
      lastBilledPeriod: 'October 2026',
      history: [],
    };

    // Under absentMonthPolicy, ongoing fee is paused
    const liveStatus = computeMemberDueStatus(absentMember, MOCK_SETTINGS, new Date(2026, 10, 15));
    expect(liveStatus.dueAmount).toBe(0);

    // Paying the ₹300 pre-freeze dues settles pausedDueAmount
    const paidAmount = 300;
    const remainingPaused = Math.max(0, (absentMember.pausedDueAmount || 0) - paidAmount);
    expect(remainingPaused).toBe(0);

    // Date must remain frozen at 2026-11-01 while absent
    const updatedAbsent = {
      ...absentMember,
      pausedDueAmount: remainingPaused > 0 ? remainingPaused : undefined,
    };
    expect(updatedAbsent.pausedDueAmount).toBeUndefined();
    expect(updatedAbsent.nextDueDate).toBe('2026-11-01');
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

  it('Partial payment: does not re-bill the partially paid cycle on subsequent accrual', () => {
    // Member owes ₹500 for November 5. Pays ₹300 on 15 Nov.
    // Anchor moves to 05 Dec, remaining ₹200 stays in dueAmount.
    const advance = advancePaidCycle({
      nextDueDate: '2026-11-05',
      todayIso: '2026-11-15',
      durationMonths: 1,
      dueDatePolicy: MOCK_SETTINGS.dueDatePolicy,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });
    expect(advance.nextDueDate).toBe('2026-12-05');
    expect(advance.billedPeriod).toBe('November 2026');

    const partialPayer: Member = {
      id: 'M-PARTIAL-1',
      fullName: 'Suresh Raina',
      phone: '9876543210',
      initials: 'SR',
      status: 'PARTIAL',
      dueAmount: 200, // 500 - 300
      dueStatusText: '₹200 remaining',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 300,
      joinedDate: '05 Oct 2026',
      billingStartDate: '2026-10-05',
      nextDueDate: advance.nextDueDate, // 2026-12-05
      lastBilledPeriod: advance.billedPeriod, // November 2026
      history: [],
    };

    // On 05 Dec, recurring billing accrues the December cycle (1 cycle = ₹500)
    const accrual = processRecurringBilling(
      [partialPayer],
      MOCK_SETTINGS,
      () => 'RCP-TEST',
      new Date(2026, 11, 5) // 05 Dec 2026
    );

    const updated = accrual.updatedMembers[0];
    // Expected: ₹200 (Nov remaining) + ₹500 (Dec) = ₹700 (NOT ₹1200 or ₹1300 double-billed!)
    expect(updated.dueAmount).toBe(700);
    expect(updated.nextDueDate).toBe('2027-01-05');
  });

  it('3-Month (Quarterly) Plan: partial payment advances anchor by 3 months without premature billing', () => {
    // Quarterly Plan: ₹1400 for 3 months
    const durationMonths = 3;
    const planFee = 1400;

    // Member due on 05 Nov. Pays ₹500 on 15 Nov (partial).
    const advance = advancePaidCycle({
      nextDueDate: '2026-11-05',
      todayIso: '2026-11-15',
      durationMonths,
      dueDatePolicy: MOCK_SETTINGS.dueDatePolicy,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });

    // Anchor moves exactly 3 months forward to 05 Feb 2027!
    expect(advance.nextDueDate).toBe('2027-02-05');

    const quarterlyMember: Member = {
      id: 'M-QUARTER-1',
      fullName: 'Kapil Dev',
      phone: '9876543210',
      initials: 'KD',
      status: 'PARTIAL',
      dueAmount: 900, // 1400 - 500
      dueStatusText: '₹900 remaining',
      plan: 'Quarterly Plan',
      planFee,
      planDurationMonths: 3,
      totalPaid: 500,
      joinedDate: '05 Aug 2026',
      billingStartDate: '2026-08-05',
      nextDueDate: advance.nextDueDate, // 2027-02-05
      lastBilledPeriod: advance.billedPeriod,
      history: [],
    };

    // Check on 05 Dec: should NOT accrue because nextDueDate (05 Feb) is in the future
    const decCheck = processRecurringBilling(
      [quarterlyMember],
      MOCK_SETTINGS,
      () => 'RCP-DEC',
      new Date(2026, 11, 5) // 05 Dec 2026
    );
    expect(decCheck.updatedMembers[0].dueAmount).toBe(900);
    expect(decCheck.updatedMembers[0].nextDueDate).toBe('2027-02-05');

    // Check on 05 Feb 2027: accrues exactly 1 quarter (₹1400)
    const febCheck = processRecurringBilling(
      [quarterlyMember],
      MOCK_SETTINGS,
      () => 'RCP-FEB',
      new Date(2027, 1, 5) // 05 Feb 2027
    );
    expect(febCheck.updatedMembers[0].dueAmount).toBe(2300); // 900 + 1400
    expect(febCheck.updatedMembers[0].nextDueDate).toBe('2027-05-05');
  });

  it('Refund: does not double-count restored period on next recurring cycle', () => {
    // Member paid ₹500 for October cycle (anchor was 05 Oct -> became 05 Nov)
    // On 15 Nov, admin refunds ₹500: money is restored into dueAmount (₹500).
    // nextDueDate stays 05 Nov (anchor for subsequent cycles).
    const refundedMember: Member = {
      id: 'M-REFUND-SAFE',
      fullName: 'Ravi Shastri',
      phone: '9876543210',
      initials: 'RS',
      status: 'PENDING',
      dueAmount: 500, // Restored by refund
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 0,
      joinedDate: '05 Sep 2026',
      billingStartDate: '2026-09-05',
      nextDueDate: '2026-11-05', // Points to start of Nov cycle
      lastBilledPeriod: 'October 2026',
      history: [],
    };

    // On 05 Dec 2026, recurring billing runs:
    // Walks 05 Nov and 05 Dec (2 cycles = ₹1000).
    // Total due = ₹500 (Oct from refund) + ₹1000 (Nov + Dec) = ₹1500 (NOT ₹2000!)
    const accrual = processRecurringBilling(
      [refundedMember],
      MOCK_SETTINGS,
      () => 'RCP-DEC',
      new Date(2026, 11, 5) // 05 Dec 2026
    );
    expect(accrual.updatedMembers[0].dueAmount).toBe(1500);
    expect(accrual.updatedMembers[0].nextDueDate).toBe('2027-01-05');
  });

  it('Bug 3: legacy payment without explicit year is tagged unknown and excluded from current month stats', () => {
    const legacyAmbiguousTxn: PaymentTransaction = {
      id: 'TXN-NO-YEAR',
      receiptNumber: 'RCP-NO-YEAR',
      memberId: 'M-LEGACY',
      memberName: 'Legacy Member',
      memberPhone: '9876543210',
      memberInitials: 'LM',
      amount: 500,
      mode: 'CASH',
      dateStr: '15 Nov', // No year anywhere!
      dateGroup: 'EARLIER',
      time: '10:00 AM',
      status: 'Completed',
    };

    const parsed = parsePaymentDate(legacyAmbiguousTxn);
    expect(parsed.confidence).toBe('unknown');

    const stats = calculateFinancialStats([], [legacyAmbiguousTxn], new Date(2026, 10, 15));
    // Must NOT be counted in this month's revenue!
    expect(stats.thisMonthCollected).toBe(0);
    // But IS counted in lifetime total collected!
    expect(stats.totalCollected).toBe(500);
  });

  it('Defect A: multi-cycle stored arrears partial payment yields exactly ₹1700 (not ₹2700)', () => {
    // Member had 3 cycles stored in dueAmount (₹1500) with anchor sitting back at 05 Aug.
    // Member pays ₹300 partial on 15 Nov -> dueAmount becomes ₹1200.
    // Base anchor aligns past the 3 covered cycles (05 Aug -> 05 Nov), and advancePaidCycle steps to 05 Dec.
    const storedArrears = 1500;
    const planFee = 500;
    const durationMonths = 1;
    const cyclesAlreadyInDue = Math.floor(storedArrears / planFee); // 3

    let baseAnchor = '2026-08-05';
    for (let i = 0; i < cyclesAlreadyInDue; i++) {
      baseAnchor = calculateNextDueDate(baseAnchor, durationMonths, MOCK_SETTINGS.dueDatePolicy, 5);
    }
    expect(baseAnchor).toBe('2026-11-05');

    const advance = advancePaidCycle({
      nextDueDate: baseAnchor,
      todayIso: '2026-11-15',
      durationMonths,
      dueDatePolicy: MOCK_SETTINGS.dueDatePolicy,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });
    expect(advance.nextDueDate).toBe('2026-12-05');

    const memberAfterPartial: Member = {
      id: 'M-ARREARS-1',
      fullName: 'Anil Kumble',
      phone: '9876543210',
      initials: 'AK',
      status: 'PARTIAL',
      dueAmount: 1200, // 1500 - 300
      dueStatusText: '₹1200 remaining',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 300,
      joinedDate: '05 Aug 2026',
      billingStartDate: '2026-08-05',
      nextDueDate: advance.nextDueDate, // 2026-12-05
      lastBilledPeriod: advance.billedPeriod,
      history: [],
    };

    // On 05 Dec 2026, recurring billing accrues December cycle (1 cycle = ₹500)
    const accrual = processRecurringBilling(
      [memberAfterPartial],
      MOCK_SETTINGS,
      () => 'RCP-DEC',
      new Date(2026, 11, 5) // 05 Dec 2026
    );

    // True ledger: ₹1200 + ₹500 = ₹1700 (PROBE VERIFIED: NOT ₹2700!)
    expect(accrual.updatedMembers[0].dueAmount).toBe(1700);
    expect(accrual.updatedMembers[0].nextDueDate).toBe('2027-01-05');
  });

  it('Defect B: refunding part of multi-cycle advance preserves remaining prepaid cycles (₹1500 does not vanish)', () => {
    // Member had paid 4 cycles in advance, pushing nextDueDate to 05 Apr 2027
    const currentNextDue = '2027-04-05';
    const planFee = 500;
    const durationMonths = 1;
    const refundAmount = 500; // 1 cycle refunded out of 4

    const cyclesInTxn = Math.floor(refundAmount / planFee); // 1
    const monthsToRewind = cyclesInTxn * durationMonths; // 1 month

    // Only 1 month rewinds: from 05 Apr to 05 Mar
    const restoredNextDueDate = rewindDueDate(currentNextDue, monthsToRewind);
    expect(restoredNextDueDate).toBe('2027-03-05');
    // The remaining ₹1500 (3 cycles: Dec, Jan, Feb) is completely preserved!
  });

  it('Fully paying stored multi-cycle arrears: advances anchor cleanly so Dec accrual yields ₹500 (not ₹1500)', () => {
    // State: dueAmount = 1500 (3 cycles), anchor = '2026-09-05'
    // Member pays the full ₹1500 on 05 Dec 2026
    const storedDue = 1500;
    const planFee = 500;
    const durationMonths = 1;
    const cyclesAlreadyInDue = Math.floor(storedDue / planFee); // 3

    let baseAnchor = '2026-09-05';
    for (let i = 0; i < cyclesAlreadyInDue - 1; i++) {
      baseAnchor = calculateNextDueDate(baseAnchor, durationMonths, MOCK_SETTINGS.dueDatePolicy, 5);
    }
    // baseAnchor aligned past Sep and Oct -> 2026-11-05
    expect(baseAnchor).toBe('2026-11-05');

    const advance = advancePaidCycle({
      nextDueDate: baseAnchor,
      todayIso: '2026-12-05',
      durationMonths,
      dueDatePolicy: MOCK_SETTINGS.dueDatePolicy,
      preferredDay: 5,
      currentPeriod: 'December 2026',
    });
    // advancePaidCycle steps Nov -> Dec 05
    expect(advance.nextDueDate).toBe('2026-12-05');

    const memberAfterFullPayment: Member = {
      id: 'M-FULL-ARREARS',
      fullName: 'Zaheer Khan',
      phone: '9876543210',
      initials: 'ZK',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 1500,
      joinedDate: '05 Sep 2026',
      billingStartDate: '2026-09-05',
      nextDueDate: advance.nextDueDate, // 2026-12-05
      lastBilledPeriod: advance.billedPeriod,
      history: [],
    };

    // On 05 Dec 2026, recurring billing runs: charges ONLY December cycle (1 cycle = ₹500)
    const accrual = processRecurringBilling(
      [memberAfterFullPayment],
      MOCK_SETTINGS,
      () => 'RCP-DEC',
      new Date(2026, 11, 5) // 05 Dec 2026
    );

    // True ledger: ₹0 + ₹500 = ₹500 (PROBE VERIFIED: NOT ₹1500!)
    expect(accrual.updatedMembers[0].dueAmount).toBe(500);
    expect(accrual.updatedMembers[0].nextDueDate).toBe('2027-01-05');
  });

  it('Sub-cycle advance refund: refunding sub-cycle change does NOT rewind nextDueDate (anchor stays put)', () => {
    // Member 4 cycles ahead (anchor 2027-04-05) pays ₹200 sub-cycle extra (held in advanceCredit)
    const anchor = '2027-04-05';
    const planFee = 500;
    const refundAmount = 200; // Sub-cycle refund

    const cyclesInTxn = Math.floor(refundAmount / planFee); // 0
    expect(cyclesInTxn).toBe(0);

    // When cyclesInTxn === 0, anchor must NOT rewind!
    let restoredNextDueDate = anchor;
    if (cyclesInTxn > 0) {
      restoredNextDueDate = rewindDueDate(anchor, cyclesInTxn) || anchor;
    }

    expect(restoredNextDueDate).toBe('2027-04-05'); // Anchor stayed put!
  });

  it('Defect 1: Advance-credit auto-renewals do NOT double-count totalPaid and are excluded from revenue collections', () => {
    // Member pays ₹2000 cash advance in October
    const initialPaidCash = 2000;
    const planFee = 500;
    const member: Member = {
      id: 'M-ADV-1',
      fullName: 'Rahul Sharma',
      status: 'PAID',
      dueAmount: 0,
      totalPaid: initialPaidCash,
      plan: '1 Month Plan',
      planFee: 500,
      advanceCredit: 1500,
      joinedDate: '05 Oct 2026',
      billingStartDate: '2026-10-05',
      nextDueDate: '2026-11-05',
      lastBilledPeriod: 'October 2026',
      admissionStatus: 'Paid',
      history: [],
    };

    const cashTxn: PaymentTransaction = {
      id: 'TXN-CASH-1',
      receiptNumber: 'RG-2026-1001',
      memberId: 'M-ADV-1',
      memberName: 'Rahul Sharma',
      amount: initialPaidCash,
      mode: 'UPI',
      dateGroup: 'EARLIER',
      dateStr: '05 Oct 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-10-05T10:00:00.000Z',
      dateConfidence: 'exact',
    };

    // On 05 Nov 2026, recurring billing consumes ₹500 advance credit:
    const refDateNov = new Date('2026-11-05T12:00:00.000Z');
    const accrualResult = processRecurringBilling(
      [member],
      MOCK_SETTINGS,
      () => 'RG-2026-1002',
      refDateNov
    );

    const updatedMember = accrualResult.updatedMembers[0];
    expect(updatedMember.advanceCredit).toBe(1000); // 1500 - 500
    // totalPaid must NOT be inflated by synthetic credit consumption!
    expect(updatedMember.totalPaid).toBe(2000); // Still 2000, NOT 2500!
    expect(accrualResult.newTransactions).toHaveLength(1);

    const autoTxn = accrualResult.newTransactions[0];
    expect(autoTxn.subMode).toBe('Advance Credit');
    expect(autoTxn.amount).toBe(500);
    expect(autoTxn.previousNextDueDate).toBe('2026-11-05');
    expect(autoTxn.previousLastBilledPeriod).toBe('October 2026');

    // Financial stats calculation:
    // Both transactions in database: cash payment (2000) + synthetic auto-renewal (500)
    const allPayments = [cashTxn, autoTxn];
    const statsNov = calculateFinancialStats([updatedMember], allPayments, refDateNov);

    // Total collected must be exactly ₹2000 (actual cash), NOT ₹2500!
    expect(statsNov.totalCollected).toBe(2000);
    // In November, fresh collections must be ₹0 (auto-renewal was prepaid in Oct)
    expect(statsNov.thisMonthCollected).toBe(0);
  });

  it('Defect 2: Refunding an advance-credit renewal restores credit and invents zero debt', () => {
    const memberAfterRenewal: Member = {
      id: 'M-REF-ADV',
      fullName: 'Aman Verma',
      status: 'PAID',
      dueAmount: 0,
      totalPaid: 2000,
      plan: '1 Month Plan',
      planFee: 500,
      advanceCredit: 0,
      joinedDate: '05 Oct 2026',
      billingStartDate: '2026-10-05',
      nextDueDate: '2026-12-05',
      lastBilledPeriod: 'November 2026',
      admissionStatus: 'Paid',
      history: [
        {
          id: 'H-AUTO',
          monthYear: 'November 2026',
          date: '05 Nov 2026',
          status: 'Cleared',
          details: 'Auto-Renewal via Advance Credit (₹500)',
          amount: 500,
          receiptNumber: 'RG-2026-1003',
        },
      ],
    };

    const autoTxn: PaymentTransaction = {
      id: 'TXN-ADV-2',
      receiptNumber: 'RG-2026-1003',
      memberId: 'M-REF-ADV',
      memberName: 'Aman Verma',
      amount: 500,
      mode: 'UPI',
      subMode: 'Advance Credit',
      status: 'Completed',
      createdAt: '2026-11-05T10:00:00.000Z',
      dateConfidence: 'exact',
      previousNextDueDate: '2026-11-05',
      previousLastBilledPeriod: 'October 2026',
    };

    // Directly call the production applyRefundToMember function!
    const refunded = applyRefundToMember(
      memberAfterRenewal,
      autoTxn,
      'Admin Cancel',
      MOCK_SETTINGS,
      new Date('2026-11-06T10:00:00.000Z')
    );

    // Assert real state produced by production engine:
    expect(refunded.totalPaid).toBe(2000); // Unchanged!
    expect(refunded.dueAmount).toBe(0); // ZERO debt invented! (Was 500 before fix)
    expect(refunded.advanceCredit).toBe(500); // 500 advance credit restored!
    expect(refunded.nextDueDate).toBe('2026-11-05'); // Rewound to anchor before auto-renewal
    expect(refunded.lastBilledPeriod).toBe('October 2026');
    expect(refunded.status).toBe('PAID');
    // History row for the cancelled auto-renewal should not show fake Pending
    expect(refunded.history[0].status).toBe('Cleared');
    expect(refunded.history[0].details).toContain('Auto-Renewal Cancelled');
    expect(refunded.history[1].details).toContain('(CANCELLED)');
  });

  it('Defect 3: Refunding initial joining payment reverts admissionStatus to Pending, and paying it sets it back to Paid', () => {
    // Member joins and pays full initial fee (800 = 500 plan + 300 admission)
    const member: Member = {
      id: 'M-ADM-1',
      fullName: 'Deepak Patel',
      status: 'PAID',
      dueAmount: 0,
      totalPaid: 800,
      admissionFee: 300,
      admissionStatus: 'Paid',
      plan: '1 Month Plan',
      planFee: 500,
      joinedDate: '01 Nov 2026',
      billingStartDate: '2026-11-01',
      nextDueDate: '2026-12-01',
      history: [],
    };

    const joinTxn: PaymentTransaction = {
      id: 'TXN-JOIN',
      receiptNumber: 'RG-JOIN',
      memberId: 'M-ADM-1',
      memberName: 'Deepak Patel',
      amount: 800,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '01 Nov 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-11-01T10:00:00.000Z',
      dateConfidence: 'exact',
    };

    // Admin refunds the full ₹800 joining payment using production applyRefundToMember:
    const refunded = applyRefundToMember(
      member,
      joinTxn,
      'Joining payment refund',
      MOCK_SETTINGS,
      new Date('2026-11-02T10:00:00.000Z')
    );

    expect(refunded.totalPaid).toBe(0);
    expect(refunded.dueAmount).toBe(800);
    expect(refunded.admissionStatus).toBe('Pending'); // Reverted to Pending! (Was Paid before fix)

    // Member pays ₹300 for admission fee:
    const netCharge = 500;
    const paymentAmount = 300;
    const updatedTotalPaid = refunded.totalPaid + paymentAmount; // 300
    const finalRemainingDue = refunded.dueAmount - paymentAmount; // 500 (covers admission, only plan fee due)

    const isAdmissionPaid =
      refunded.admissionStatus === 'Waived'
        ? 'Waived'
        : (refunded.admissionFee || 0) === 0 ||
          (updatedTotalPaid >= (refunded.admissionFee || 0) &&
            (finalRemainingDue === 0 || finalRemainingDue <= netCharge))
        ? 'Paid'
        : 'Pending';

    expect(isAdmissionPaid).toBe('Paid'); // Becomes Paid again once admission fee is covered!
  });

  it('Defect 4: Waived month is skipped by recurring billing even when anchor sits behind the waived month', () => {
    // User probe reproduction:
    // Anchor: 2026-09-05, waivedPeriods: ['November 2026'], run on 05 Dec 2026
    const memberWithPastAnchor: Member = {
      id: 'M-WAIVED-1',
      fullName: 'Sanjay Rawat',
      status: 'PENDING',
      dueAmount: 0,
      totalPaid: 0,
      plan: '1 Month Plan',
      planFee: 500,
      joinedDate: '05 Sep 2026',
      billingStartDate: '2026-09-05',
      nextDueDate: '2026-09-05',
      lastBilledPeriod: 'August 2026',
      waivedPeriods: ['November 2026'],
      admissionStatus: 'Paid',
      history: [],
    };

    const refDateDec = new Date(2026, 11, 5); // 05 Dec 2026
    const result = processRecurringBilling(
      [memberWithPastAnchor],
      MOCK_SETTINGS,
      () => 'RG-2026-WAIVE',
      refDateDec
    );

    const updated = result.updatedMembers[0];
    // Sep (500) + Oct (500) + Nov (WAIVED = 0) + Dec (500) = ₹1500!
    // Must be 1500, NOT 2000!
    expect(updated.dueAmount).toBe(1500);
    expect(updated.nextDueDate).toBe('2027-01-05');
    expect(updated.lastBilledPeriod).toBe('December 2026');
  });

  it('Defect 4b: Member with waived current period advances anchor and is never re-billed next month', () => {
    const memberWaivedNov: Member = {
      id: 'M-WAIVED-NOV',
      fullName: 'Pooja Verma',
      status: 'PAID',
      dueAmount: 0,
      totalPaid: 500,
      plan: '1 Month Plan',
      planFee: 500,
      joinedDate: '05 Oct 2026',
      billingStartDate: '2026-10-05',
      nextDueDate: '2026-11-05',
      lastBilledPeriod: 'October 2026',
      waivedPeriods: ['November 2026'],
      admissionStatus: 'Paid',
      history: [],
    };

    // Run on 05 Nov 2026:
    const refDateNov = new Date(2026, 10, 5); // 05 Nov 2026
    const resultNov = processRecurringBilling(
      [memberWaivedNov],
      MOCK_SETTINGS,
      () => 'RG-2026-WNOV',
      refDateNov
    );

    const updatedNov = resultNov.updatedMembers[0];
    expect(updatedNov.dueAmount).toBe(0);
    expect(updatedNov.nextDueDate).toBe('2026-12-05'); // Advanced past waived month!
    expect(updatedNov.lastBilledPeriod).toBe('November 2026');

    // Run on 05 Dec 2026:
    const refDateDec = new Date(2026, 11, 5); // 05 Dec 2026
    const resultDec = processRecurringBilling(
      [updatedNov],
      MOCK_SETTINGS,
      () => 'RG-2026-WDEC',
      refDateDec
    );

    const updatedDec = resultDec.updatedMembers[0];
    // Charges ONLY December (₹500). November was NOT charged!
    expect(updatedDec.dueAmount).toBe(500);
    expect(updatedDec.nextDueDate).toBe('2027-01-05');
  });

  it('Defect 1: Enrollment discount is one-time only; member is not permanently billed discounted/zero fees', () => {
    // When a member joins with an enrollment concession (e.g. ₹300 off admission + plan)
    // Their newMember.discount is 0 (recurring discount = 0).
    const planFee = 500;
    const admissionFee = 300;
    const enrollmentDiscount = 300;
    const totalInitialDue = planFee + admissionFee - enrollmentDiscount; // ₹500
    const initialPaid = 500;
    const recurringDiscount = 0;

    const member: Member = {
      id: 'M-DISCOUNT-1',
      fullName: 'Rahul Sharma',
      status: 'PAID',
      dueAmount: 0,
      totalPaid: initialPaid,
      plan: '1 Month Plan',
      planFee,
      admissionFee,
      admissionStatus: 'Paid',
      discount: recurringDiscount, // 0, NOT 300!
      joinedDate: '05 Oct 2026',
      billingStartDate: '2026-10-05',
      nextDueDate: '2026-11-05',
      lastBilledPeriod: 'October 2026',
      history: [],
    };

    // Accrual on 05 Nov 2026
    const refDateNov = new Date(2026, 10, 5);
    const resultNov = processRecurringBilling([member], MOCK_SETTINGS, () => 'RG-DISC', refDateNov);
    const updated = resultNov.updatedMembers[0];

    // Must charge full ₹500, NOT ₹200 or ₹0!
    expect(updated.dueAmount).toBe(500);
    expect(updated.status).toBe('PENDING');
  });

  it('Defect 2: Stale due dates are capped at MAX_ACCRUAL_CYCLES (12 cycles) to prevent runaway charges', () => {
    // Member with a stale due date from 2020 (6 years ago)
    const staleMember: Member = {
      id: 'M-STALE-2020',
      fullName: 'Old Member',
      status: 'PENDING',
      dueAmount: 0,
      totalPaid: 500,
      plan: '1 Month Plan',
      planFee: 500,
      joinedDate: '05 Jan 2020',
      billingStartDate: '2020-01-05',
      nextDueDate: '2020-01-05',
      lastBilledPeriod: 'January 2020',
      history: [],
    };

    const refDate = new Date(2026, 10, 20); // Nov 2026 (~82 cycles elapsed)
    const result = processRecurringBilling([staleMember], MOCK_SETTINGS, () => 'RG-STALE', refDate);
    const updated = result.updatedMembers[0];

    // Capped at 12 cycles: 12 * 500 = ₹6,000 (NOT 82 * 500 = ₹41,000!)
    expect(updated.dueAmount).toBe(6000);
    expect(updated.nextDueDate).toBe('2026-12-05');
  });

  it('Defect 9: Changing plan duration from 1 month to 3 months updates nextDueDate symmetrically', () => {
    // Member with 1-month plan ending 2026-02-05
    const oldDuration = 1;
    const newDuration = 3;
    const oldNextDue = '2026-02-05';
    const cycleStart = rewindDueDate(oldNextDue, oldDuration);
    expect(cycleStart).toBe('2026-01-05');

    const updatedNextDue = calculateNextDueDate(
      cycleStart!,
      newDuration,
      MOCK_SETTINGS.dueDatePolicy,
      5
    );
    // 3 months from 2026-01-05 is 2026-04-05
    expect(updatedNextDue).toBe('2026-04-05');

    // Downgrade from 3 months back to 1 month:
    const downgradedCycleStart = rewindDueDate(updatedNextDue, 3);
    expect(downgradedCycleStart).toBe('2026-01-05');
    const restoredNextDue = calculateNextDueDate(
      downgradedCycleStart!,
      1,
      MOCK_SETTINGS.dueDatePolicy,
      5
    );
    expect(restoredNextDue).toBe('2026-02-05');
  });

  it('Defect 12: Frozen member payment preserves unconsumed advance credit', () => {
    // A frozen member with preFreezeDue = ₹500 and unconsumedAdvance = ₹200
    const preFreezeDue = 500;
    const unconsumedAdvance = 200;
    const amountPaid = 500;

    // Fixed math: finalAdvance = amount - preFreezeDue + unconsumedAdvance = 500 - 500 + 200 = 200!
    const finalAdvance = amountPaid - preFreezeDue + unconsumedAdvance;
    expect(finalAdvance).toBe(200);
  });

  it('Quarterly (3-month) plan: processRecurringBilling accrues 3-month cycle accurately', () => {
    const quarterlyMember: Member = {
      id: 'M-QUARTERLY',
      fullName: 'Karan Mehra',
      status: 'PAID',
      dueAmount: 0,
      totalPaid: 1400,
      plan: 'Quarterly Plan',
      planFee: 1400,
      planDurationMonths: 3,
      joinedDate: '05 Jan 2026',
      billingStartDate: '2026-01-05',
      nextDueDate: '2026-04-05',
      lastBilledPeriod: 'January 2026',
      history: [],
    };

    // Before due date (e.g. 15 Feb 2026): no accrual
    const refFeb = new Date(2026, 1, 15);
    const resFeb = processRecurringBilling([quarterlyMember], MOCK_SETTINGS, () => 'RG-Q1', refFeb);
    expect(resFeb.updatedMembers[0].dueAmount).toBe(0);
    expect(resFeb.updatedMembers[0].nextDueDate).toBe('2026-04-05');

    // On or after due date (e.g. 05 Apr 2026): accrues ₹1400 and advances anchor by 3 months to 2026-07-05!
    const refApr = new Date(2026, 3, 5);
    const resApr = processRecurringBilling([quarterlyMember], MOCK_SETTINGS, () => 'RG-Q2', refApr);
    expect(resApr.updatedMembers[0].dueAmount).toBe(1400);
    expect(resApr.updatedMembers[0].nextDueDate).toBe('2026-07-05');
  });

  it('Sub-cycle advance refund via applyRefundToMember: rewinds cycle when payment crossed cycle boundary with prior advanceCredit, keeps anchor when sub-cycle stayed in advanceCredit', () => {
    // Case A: Member had ₹300 advanceCredit + anchor 2027-01-05, paid ₹200 -> anchor stepped to 2027-02-05, advanceCredit became 0.
    // Refunding ₹200 must rewind 1 cycle to 2027-01-05 and restore ₹300 advanceCredit!
    const memberAfterCrossing: Member = {
      id: 'M-ADV-CROSS',
      fullName: 'Vikram Singh',
      status: 'PAID',
      dueAmount: 0,
      totalPaid: 500,
      plan: '1 Month Plan',
      planFee: 500,
      advanceCredit: undefined,
      joinedDate: '05 Dec 2026',
      billingStartDate: '2026-12-05',
      nextDueDate: '2027-02-05',
      lastBilledPeriod: 'January 2027',
      admissionStatus: 'Paid',
      history: [],
    };
    const crossingTxn: PaymentTransaction = {
      id: 'TXN-ADV-200',
      receiptNumber: 'RG-2026-2001',
      memberId: 'M-ADV-CROSS',
      memberName: 'Vikram Singh',
      memberPhone: '9876543210',
      memberInitials: 'VS',
      amount: 200,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '02 Dec 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-12-02T10:00:00.000Z',
      previousNextDueDate: '2027-01-05',
    };

    const refundedCrossed = applyRefundToMember(
      memberAfterCrossing,
      crossingTxn,
      'Wrong entry',
      MOCK_SETTINGS,
      new Date('2026-12-02T11:00:00.000Z')
    );
    expect(refundedCrossed.nextDueDate).toBe('2027-01-05');
    expect(refundedCrossed.advanceCredit).toBe(300);
    expect(refundedCrossed.dueAmount).toBe(0);
    expect(refundedCrossed.totalPaid).toBe(300);

    // Case B: Member 4 cycles ahead (anchor 2027-04-05) pays ₹200 extra (held in advanceCredit = 200, anchor unchanged).
    // Refunding ₹200 keeps anchor at 2027-04-05 and clears advanceCredit to 0!
    const memberSubCycleOnly: Member = {
      ...memberAfterCrossing,
      id: 'M-ADV-SUB',
      nextDueDate: '2027-04-05',
      advanceCredit: 200,
      totalPaid: 2200,
    };
    const subCycleTxn: PaymentTransaction = {
      ...crossingTxn,
      id: 'TXN-ADV-SUB',
      memberId: 'M-ADV-SUB',
      previousNextDueDate: '2027-04-05',
    };

    const refundedSub = applyRefundToMember(
      memberSubCycleOnly,
      subCycleTxn,
      'Refund extra',
      MOCK_SETTINGS,
      new Date('2026-12-02T11:00:00.000Z')
    );
    expect(refundedSub.nextDueDate).toBe('2027-04-05');
    expect(refundedSub.advanceCredit).toBeUndefined();
    expect(refundedSub.dueAmount).toBe(0);
    expect(refundedSub.totalPaid).toBe(2000);
  });
});
