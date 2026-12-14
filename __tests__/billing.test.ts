import { describe, it, expect } from 'vitest';
import {
  computeMemberDueStatus,
  processRecurringBilling,
  calculateCustomPaymentDues,
  parsePaymentDate,
  resolveAdmissionStatus,
  resolveSyncedAnchorForStoredDue,
  resolveEffectiveReceipt,
  applyRefundToMember,
  getDaysUntilNextDue,
  isMemberDueSoon,
  pruneSettledPendingHistory,
} from '../src/utils/billing';
import {
  calculateNextDueDate,
  parseFlexibleDate,
  migrateToV3,
  resolvePlanDurationMonths,
} from '../src/utils/migrations';
import { Member, GymSettings, PaymentTransaction } from '../src/types';

const mockSettings: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Bokaro',
  gymAddress: 'Bokaro',
  ownerName: 'Owner',
  phone: '9999999999',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 800,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: 'Hello {name}',
  plans: [
    { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'p2', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
    { id: 'p3', name: '12 Months Plan', durationMonths: 12, fee: 5000 },
  ],
};

const createMockMember = (overrides: Partial<Member> = {}): Member => ({
  id: 'M-101',
  fullName: 'Aman Kumar',
  phone: '9876543210',
  initials: 'AK',
  status: 'PAID',
  dueAmount: 0,
  dueStatusText: 'Fees Cleared',
  plan: '1 Month Plan',
  planFee: 500,
  totalPaid: 500,
  joinedDate: '15 Jan 2026',
  admissionFee: 800,
  admissionStatus: 'Paid',
  billingStartDate: '2026-01-15',
  nextDueDate: '2026-02-15',
  planDurationMonths: 1,
  history: [],
  ...overrides,
});

describe('Money & Billing Logic — computeMemberDueStatus', () => {
  it('returns Fees Cleared for paid member before due date', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
    });
    const refDate = new Date(2026, 1, 10); // 10 Feb 2026
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.isOverdue).toBe(false);
    expect(status.dueStatusText).toBe('Fees Cleared');
  });

  it('detects Due Today on the exact target due date', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 500,
    });
    const refDate = new Date(2026, 1, 15); // 15 Feb 2026
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PENDING');
    expect(status.dueAmount).toBe(500);
    expect(status.isOverdue).toBe(false);
    expect(status.dueStatusText).toBe('Due today');
  });

  it('detects Overdue by exact days after due date passes', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 500,
    });
    const refDate = new Date(2026, 1, 18); // 18 Feb 2026 (3 days late)
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PENDING');
    expect(status.dueAmount).toBe(500);
    expect(status.isOverdue).toBe(true);
    expect(status.daysRemainingOrOverdue).toBe(3);
    expect(status.dueStatusText).toBe('Overdue by 3 days');
  });

  it('applies advance credit against overdue plan fee', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 500,
      advanceCredit: 200, // Member previously overpaid 200
    });
    const refDate = new Date(2026, 1, 20); // 5 days late
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PENDING');
    expect(status.dueAmount).toBe(300); // 500 - 200
    expect(status.isOverdue).toBe(true);
    expect(status.dueStatusText).toBe('Overdue by 5 days');
  });

  it('keeps member Cleared when advance credit covers the full plan fee', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 500,
      advanceCredit: 500,
    });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.isOverdue).toBe(false);
    expect(status.dueStatusText).toBe('Covered by Advance');
  });

  it('marks member PAID and Covered by Advance when stored dueAmount > 0 but covered by advanceCredit', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 500,
      advanceCredit: 500,
    });
    const refDate = new Date(2026, 1, 20); // 5 days past due
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.isOverdue).toBe(false);
    expect(status.dueStatusText).toBe('Covered by Advance');
  });

  it('pauses dues when member is marked absent and absentMonthPolicy is enabled', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 500,
      isAbsent: true,
    });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.dueStatusText).toBe('Absent (Fee Paused by Policy)');
  });

  it('correctly reports Due today when a member with pending dues resumes on today', () => {
    const member = createMockMember({
      nextDueDate: '2026-03-15',
      dueAmount: 500,
      isAbsent: false,
    });
    const refDate = new Date(2026, 2, 15); // Exactly 15 March 2026
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PENDING');
    expect(status.dueAmount).toBe(500);
    expect(status.isOverdue).toBe(false);
    expect(status.dueStatusText).toBe('Due today');
  });

  it('honors waivedPeriods so waived members are not flagged overdue', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      waivedPeriods: ['February 2026'],
    });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.dueStatusText).toBe('Waived');
  });

  it('returns Archived status with 0 dues for archived members', () => {
    const member = createMockMember({
      nextDueDate: '2026-01-01',
      dueAmount: 1000,
      isArchived: true,
    });
    const refDate = new Date(2026, 1, 20);
    const status = computeMemberDueStatus(member, mockSettings, refDate);

    expect(status.status).toBe('PAID');
    expect(status.dueAmount).toBe(0);
    expect(status.dueStatusText).toBe('Archived Member');
  });
});

describe('Money & Billing Logic — calculateCustomPaymentDues', () => {
  it('handles exact payment clearing dueAmount with 0 advance', () => {
    const result = calculateCustomPaymentDues(500, 500, 0);

    expect(result.remainingDue).toBe(0);
    expect(result.newAdvance).toBe(0);
    expect(result.newStatus).toBe('PAID');
    expect(result.dueStatusText).toBe('Fees Cleared');
  });

  it('handles partial payment leaving correct remaining balance', () => {
    const result = calculateCustomPaymentDues(500, 300, 0);

    expect(result.remainingDue).toBe(200);
    expect(result.newAdvance).toBe(0);
    expect(result.newStatus).toBe('PARTIAL');
    expect(result.dueStatusText).toBe('₹200 remaining');
  });

  it('handles overpayment crediting excess to advanceCredit', () => {
    const result = calculateCustomPaymentDues(500, 800, 0);

    expect(result.remainingDue).toBe(0);
    expect(result.newAdvance).toBe(300); // 800 - 500
    expect(result.newStatus).toBe('PAID');
    expect(result.dueStatusText).toBe('Advance: ₹300');
  });

  it('accumulates on top of existing advance credit during overpayment', () => {
    const result = calculateCustomPaymentDues(500, 700, 150);

    expect(result.remainingDue).toBe(0);
    expect(result.newAdvance).toBe(350); // 150 + 200 excess
    expect(result.newStatus).toBe('PAID');
  });
});

describe('Money & Billing Logic — calculateNextDueDate & parseFlexibleDate', () => {
  it('advances 1 month to the exact same day of month', () => {
    const next = calculateNextDueDate('2026-01-02', 1);
    expect(next).toBe('2026-02-02');
  });

  it('advances 1 month from mid-month joining date', () => {
    const next = calculateNextDueDate('2026-01-15', 1);
    expect(next).toBe('2026-02-15');
  });

  it('clamps 31st Jan to 28th Feb (non-leap year)', () => {
    const next = calculateNextDueDate('2026-01-31', 1);
    expect(next).toBe('2026-02-28');
  });

  it('handles 3-month quarterly plan properly', () => {
    const next = calculateNextDueDate('2026-01-10', 3);
    expect(next).toBe('2026-04-10');
  });

  it('handles 12-month annual plan properly', () => {
    const next = calculateNextDueDate('2026-01-10', 12);
    expect(next).toBe('2027-01-10');
  });

  it('restores preferred anniversary day when previous month was clamped', () => {
    const next = calculateNextDueDate('2026-02-28', 1, undefined, 31);
    expect(next).toBe('2026-03-31');
  });

  it('correctly handles earlier/backdated joining dates from past years and slash formats', () => {
    const parsedPast = parseFlexibleDate('15 Aug 2024');
    expect(parsedPast.getFullYear()).toBe(2024);
    expect(parsedPast.getMonth()).toBe(7); // August is 0-indexed 7
    expect(parsedPast.getDate()).toBe(15);

    const parsedSlash = parseFlexibleDate('15/08/2024');
    expect(parsedSlash.getFullYear()).toBe(2024);
    expect(parsedSlash.getMonth()).toBe(7);
    expect(parsedSlash.getDate()).toBe(15);

    const nextDue = calculateNextDueDate('2024-08-15', 1);
    expect(nextDue).toBe('2024-09-15');
  });

  it('clamps impossible calendar days like Feb 31 without overflowing to March', () => {
    const clamped = parseFlexibleDate('2026-02-31');
    expect(clamped.getFullYear()).toBe(2026);
    expect(clamped.getMonth()).toBe(1); // February
    expect(clamped.getDate()).toBe(28);
  });

  it('correctly parses leap year backdated joining dates', () => {
    const leapDate = parseFlexibleDate('29 Feb 2024');
    expect(leapDate.getFullYear()).toBe(2024);
    expect(leapDate.getMonth()).toBe(1);
    expect(leapDate.getDate()).toBe(29);
  });

  it('returns invalid Date on corrupt or unparseable date strings instead of silently defaulting to today', () => {
    const invalid1 = parseFlexibleDate('not-a-date');
    expect(isNaN(invalid1.getTime())).toBe(true);

    const invalid2 = parseFlexibleDate('');
    expect(isNaN(invalid2.getTime())).toBe(true);

    const invalid3 = parseFlexibleDate(undefined);
    expect(isNaN(invalid3.getTime())).toBe(true);

    const withFallback = parseFlexibleDate('corrupt', new Date('2026-01-01'));
    expect(withFallback.getFullYear()).toBe(2026);
  });

  it('normalizes legacy YYYY-MM lastBilledPeriod during migrateToV3', () => {
    const member = createMockMember({
      lastBilledPeriod: '2026-01',
    });
    const migrated = migrateToV3({ members: [member], payments: [], settings: mockSettings });
    expect(migrated.members[0].lastBilledPeriod).toBe('January 2026');
  });

  it('parses explicit dateStr in parsePaymentDate even if legacy dateGroup is TODAY', () => {
    const legacyTxn: PaymentTransaction = {
      id: 'TXN-LEGACY',
      receiptNumber: 'RG-2026-1001',
      memberId: 'M-101',
      memberName: 'Aman Kumar',
      memberPhone: '9876543210',
      memberInitials: 'AK',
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
    expect(parsed.date.getMonth()).toBe(0); // January, NOT current month
    expect(parsed.date.getDate()).toBe(15);
  });
});

describe('Money & Billing Logic — processRecurringBilling', () => {
  it('auto-renews member using advance credit when advance >= planFee', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 500,
      advanceCredit: 800,
      lastBilledPeriod: 'January 2026',
    });

    let receiptGenerated = false;
    const reserveReceipt = () => {
      receiptGenerated = true;
      return 'RG-2026-1050';
    };

    const refDate = new Date(2026, 1, 16); // 16 Feb 2026 (due date passed)
    const result = processRecurringBilling([member], mockSettings, reserveReceipt, refDate);

    expect(result.updatedMembers).toHaveLength(1);
    const updated = result.updatedMembers[0];

    expect(updated.dueAmount).toBe(0);
    expect(updated.status).toBe('PAID');
    expect(updated.advanceCredit).toBe(300); // 800 - 500
    expect(updated.totalPaid).toBe(500); // Consuming prepaid credit does NOT double-count into totalPaid
    expect(updated.lastBilledPeriod).toBe('February 2026');
    expect(updated.nextDueDate).toBe('2026-03-15');
    expect(receiptGenerated).toBe(true);
    expect(result.newTransactions).toHaveLength(1);
    expect(result.newTransactions[0].amount).toBe(500);
    expect(result.newTransactions[0].subMode).toBe('Advance Credit');
  });

  it('accrues plan fee as pending due when member has no advance credit', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 500,
      advanceCredit: 0,
      lastBilledPeriod: 'January 2026',
    });

    const reserveReceipt = () => 'RG-2026-1051';
    const refDate = new Date(2026, 1, 16);
    const result = processRecurringBilling([member], mockSettings, reserveReceipt, refDate);

    const updated = result.updatedMembers[0];
    expect(updated.dueAmount).toBe(500);
    expect(updated.status).toBe('PENDING');
    expect(updated.dueStatusText).toBe('Due ₹500');
    expect(updated.lastBilledPeriod).toBe('February 2026');
    expect(updated.nextDueDate).toBe('2026-03-15');
    expect(result.newTransactions).toHaveLength(0);
  });

  it('accrues multi-month offline arrears across elapsed billing cycles', () => {
    const member = createMockMember({
      nextDueDate: '2026-01-15',
      dueAmount: 0,
      planFee: 500,
      advanceCredit: 0,
      lastBilledPeriod: 'December 2025',
    });

    const reserveReceipt = () => 'RG-2026-1055';
    const refDate = new Date(2026, 2, 20); // 20 Mar 2026 -> Jan 15, Feb 15, Mar 15 elapsed (3 cycles)
    const result = processRecurringBilling([member], mockSettings, reserveReceipt, refDate);

    const updated = result.updatedMembers[0];
    expect(updated.dueAmount).toBe(1500); // 3 * 500
    expect(updated.nextDueDate).toBe('2026-04-15');
    expect(updated.lastBilledPeriod).toBe('March 2026');
  });

  it('applies partial advance credit and accrues the remainder', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 500,
      advanceCredit: 200,
      lastBilledPeriod: 'January 2026',
    });

    const reserveReceipt = () => 'RG-2026-1052';
    const refDate = new Date(2026, 1, 16);
    const result = processRecurringBilling([member], mockSettings, reserveReceipt, refDate);

    const updated = result.updatedMembers[0];
    expect(updated.dueAmount).toBe(300); // 500 - 200
    expect(updated.advanceCredit).toBeUndefined();
    expect(updated.status).toBe('PENDING');
    expect(statusTextCheck(updated.dueStatusText)).toBe(true);
  });

  it('skips members who have already been billed for the current period', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      lastBilledPeriod: 'February 2026',
    });

    const reserveReceipt = () => 'RG-2026-1053';
    const refDate = new Date(2026, 1, 16); // February 2026
    const result = processRecurringBilling([member], mockSettings, reserveReceipt, refDate);

    expect(result.updatedMembers[0]).toBe(member); // Exactly same reference
    expect(result.newTransactions).toHaveLength(0);
  });

  it('honors member discount when recurring billing accrues pending dues', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      dueAmount: 0,
      planFee: 1000,
      discount: 200, // Net should be 800
      advanceCredit: 0,
      lastBilledPeriod: 'January 2026',
    });

    const reserveReceipt = () => 'RG-2026-1056';
    const refDate = new Date(2026, 1, 16);
    const result = processRecurringBilling([member], mockSettings, reserveReceipt, refDate);

    const updated = result.updatedMembers[0];
    expect(updated.dueAmount).toBe(800); // 1000 - 200 discount
    expect(updated.status).toBe('PENDING');
    expect(updated.dueStatusText).toBe('Due ₹800');
  });

  it('skips absent members under absent month policy', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-15',
      isAbsent: true,
      lastBilledPeriod: 'January 2026',
    });

    const reserveReceipt = () => 'RG-2026-1054';
    const refDate = new Date(2026, 1, 16);
    const result = processRecurringBilling([member], mockSettings, reserveReceipt, refDate);

    expect(result.updatedMembers[0]).toBe(member);
    expect(result.newTransactions).toHaveLength(0);
  });
  it('marks pay-later member with 0 initial paid as Due today on their joining date rather than Due in 30 days', () => {
    const today = new Date(2026, 10, 11); // 11 Nov 2026
    const payLaterMember = createMockMember({
      joinedDate: '11 Nov 2026',
      billingStartDate: '2026-11-11',
      nextDueDate: '2026-11-11', // Joining date is due date because initial fee is unpaid
      dueAmount: 800,
      totalPaid: 0,
      status: 'PENDING',
    });

    const statusResult = computeMemberDueStatus(payLaterMember, mockSettings, today);
    expect(statusResult.dueStatusText).toBe('Due today');
    expect(statusResult.dueAmount).toBe(800);
    expect(statusResult.isOverdue).toBe(false);
  });
});

describe('resolveAdmissionStatus on member edits', () => {
  it('never marks Pending admission as Paid when remainingDue is 0 if totalPaid is less than admissionFee', () => {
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

  it('marks Pending admission as Paid when admissionFee is reduced to 0 or totalPaid covers admissionFee', () => {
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

    expect(
      resolveAdmissionStatus({
        currentStatus: 'Pending',
        admissionFee: 500,
        totalPaid: 500,
        remainingDue: 500,
        netPlanFee: 500,
        preservePaidIfCovered: true,
      })
    ).toBe('Paid');
  });

  it('preserves Waived status and preserves Paid status for covered members even with multi-month arrears', () => {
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

    expect(
      resolveAdmissionStatus({
        currentStatus: 'Paid',
        admissionFee: 500,
        totalPaid: 1000,
        remainingDue: 1000,
        netPlanFee: 500,
        preservePaidIfCovered: true,
      })
    ).toBe('Paid');
  });

  it('marks signup admission Paid when initial partial payment covers admissionFee and remainingDue <= netPlanFee', () => {
    expect(
      resolveAdmissionStatus({
        currentStatus: 'Pending',
        admissionFee: 500,
        totalPaid: 700,
        remainingDue: 300,
        netPlanFee: 500,
      })
    ).toBe('Paid');
  });
});

describe('resolveSyncedAnchorForStoredDue', () => {
  it('excludes unpaid admission fee so Pay-Later dues never jump an extra free month', () => {
    const synced = resolveSyncedAnchorForStoredDue({
      baseAnchor: '2026-12-08',
      storedDue: 1300, // 800 admission + 500 1M plan
      netPlanCharge: 500,
      admissionStatus: 'Pending',
      admissionFee: 800,
      totalPaid: 0,
      durationMonths: 1,
      preferredDay: 8,
    });
    expect(synced).toBe('2026-12-08');
  });

  it('handles partial admission paid without skipping an extra month', () => {
    const synced = resolveSyncedAnchorForStoredDue({
      baseAnchor: '2026-12-08',
      storedDue: 1000, // 500 remaining admission + 500 1M plan
      netPlanCharge: 500,
      admissionStatus: 'Pending',
      admissionFee: 800,
      totalPaid: 300,
      durationMonths: 1,
      preferredDay: 8,
    });
    expect(synced).toBe('2026-12-08');
  });

  it('advances anchor across genuine multi-cycle accrued plan arrears', () => {
    const synced = resolveSyncedAnchorForStoredDue({
      baseAnchor: '2026-10-08',
      storedDue: 1500, // 3 monthly cycles
      netPlanCharge: 500,
      admissionStatus: 'Paid',
      admissionFee: 800,
      totalPaid: 800,
      durationMonths: 1,
      preferredDay: 8,
    });
    expect(synced).toBe('2026-12-08');
  });
});

describe('resolveEffectiveReceipt & legacy migration compatibility', () => {
  it('updates refunded slip remainingDue using HIS-REF or postRefundDue for screen, WhatsApp, and PDF', () => {
    const staleReceipt = {
      receiptNumber: 'RG-2026-1010',
      date: '08 Dec 2026',
      time: '10:00 AM',
      memberName: 'Aman Kumar',
      phone: '9876543210',
      memberId: 'M-101',
      amount: 500,
      totalFee: 500,
      mode: 'UPI' as const,
      plan: '1 Month Plan',
      gymName: 'Royal Gym',
      location: 'Bokaro',
      remainingDue: 0, // Pre-refund snapshot
    };

    const refundedTxn: PaymentTransaction = {
      id: 'TXN-1010',
      receiptNumber: 'RG-2026-1010',
      memberId: 'M-101',
      memberName: 'Aman Kumar',
      memberPhone: '9876543210',
      memberInitials: 'AK',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '08 Dec 2026',
      time: '10:00 AM',
      status: 'Refunded',
      remainingBalance: 0,
    };

    const memberWithLegacyRefundHistory = createMockMember({
      dueAmount: 500,
      history: [
        {
          id: 'HIS-REF-123',
          monthYear: 'December 2026',
          date: '08 Dec 2026',
          status: 'Pending',
          details: 'Payment Refunded: ₹500 (RG-2026-1010)',
          amount: 0,
          totalFee: 500,
          remainingBalance: 500,
          receiptNumber: 'RG-2026-1010',
        },
      ],
    });

    const resolved = resolveEffectiveReceipt(
      staleReceipt,
      refundedTxn,
      memberWithLegacyRefundHistory
    );

    expect(resolved.isRefunded).toBe(true);
    expect(resolved.effectiveRemainingDue).toBe(500);
    expect(resolved.effectiveReceipt.status).toBe('Refunded');
    expect(resolved.effectiveReceipt.remainingDue).toBe(500);
  });

  it('keeps remainingDue 0 when cancelling an Advance Credit auto-renewal', () => {
    const staleReceipt = {
      receiptNumber: 'RG-ADV-1',
      date: '08 Dec 2026',
      time: '10:00 AM',
      memberName: 'Aman Kumar',
      phone: '9876543210',
      memberId: 'M-101',
      amount: 500,
      totalFee: 500,
      mode: 'UPI' as const,
      subMode: 'Advance Credit',
      plan: '1 Month Plan',
      gymName: 'Royal Gym',
      location: 'Bokaro',
      remainingDue: 0,
    };

    const advTxn: PaymentTransaction = {
      id: 'TXN-ADV-1',
      receiptNumber: 'RG-ADV-1',
      memberId: 'M-101',
      memberName: 'Aman Kumar',
      memberPhone: '9876543210',
      memberInitials: 'AK',
      amount: 500,
      mode: 'UPI',
      subMode: 'Advance Credit',
      dateGroup: 'TODAY',
      dateStr: '08 Dec 2026',
      time: '10:00 AM',
      status: 'Refunded',
      remainingBalance: 0,
    };

    const resolved = resolveEffectiveReceipt(staleReceipt, advTxn, createMockMember({ dueAmount: 0 }));
    expect(resolved.isRefunded).toBe(true);
    expect(resolved.effectiveRemainingDue).toBe(0);
  });

  it('migrates legacy v1/v2 PAID member without admissionStatus and preserves Paid on unrelated edits', () => {
    const legacyMember = {
      id: 'M-LEGACY',
      fullName: 'Legacy User',
      phone: '9876543210',
      initials: 'LU',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 0, // Explicit zero fee must not revert to 500
      totalPaid: 0,
      joinedDate: '10 Jan 2025',
      admissionFee: 500,
      history: [],
    } as unknown as Member;

    const migrated = migrateToV3({
      members: [legacyMember],
      payments: [],
      settings: mockSettings,
    });

    expect(migrated.members[0].admissionStatus).toBe('Paid');
    expect(migrated.members[0].planFee).toBe(0);

    expect(
      resolveAdmissionStatus({
        currentStatus: migrated.members[0].admissionStatus,
        admissionFee: 500,
        totalPaid: 0,
        remainingDue: 0,
        netPlanFee: 500,
        preservePaidIfCovered: true,
      })
    ).toBe('Paid');
  });

  it('restores exact clamped month-end anchor (e.g., 31 Jan) when refunding a Cash/UPI advance payment', () => {
    const member = createMockMember({
      nextDueDate: '2026-02-28', // Stepped forward from 2026-01-31
      totalPaid: 1000,
      planFee: 500,
      dueAmount: 0,
      advanceCredit: 0,
    });
    const advPayTxn: PaymentTransaction = {
      id: 'TXN-ADV-CASH',
      receiptNumber: 'RG-2026-1099',
      memberId: 'M-101',
      memberName: 'Aman Kumar',
      memberPhone: '9876543210',
      memberInitials: 'AK',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '15 Jan 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: new Date(2026, 0, 15, 10, 0, 0).toISOString(),
      previousNextDueDate: '2026-01-31',
    };

    const refunded = applyRefundToMember(
      member,
      advPayTxn,
      'Refund advance',
      mockSettings,
      new Date(2026, 0, 16, 10, 0, 0)
    );
    expect(refunded.nextDueDate).toBe('2026-01-31');
    expect(refunded.dueAmount).toBe(0);
    expect(refunded.advanceCredit).toBeUndefined();
  });

  it('resolves custom membership plan durations dynamically from settings', () => {
    const customSettings: GymSettings = {
      ...mockSettings,
      plans: [
        ...mockSettings.plans,
        { id: 'plan_custom', name: 'Half Yearly VIP', durationMonths: 6, fee: 2700 },
      ],
    };
    expect(resolvePlanDurationMonths('Half Yearly VIP', customSettings)).toBe(6);
  });

  it('detects Due Soon (next 3 days) only for settled active members not covered by advance', () => {
    const refDate = new Date(2026, 11, 10, 12, 0, 0); // 2026-12-10
    const dueIn2Days = createMockMember({
      status: 'PAID',
      dueAmount: 0,
      nextDueDate: '2026-12-12',
    });
    const dueToday = createMockMember({
      status: 'PAID',
      dueAmount: 0,
      nextDueDate: '2026-12-10',
    });
    const dueIn4Days = createMockMember({
      status: 'PAID',
      dueAmount: 0,
      nextDueDate: '2026-12-14',
    });
    const alreadyPending = createMockMember({
      status: 'PENDING',
      dueAmount: 500,
      nextDueDate: '2026-12-11',
    });
    const coveredByAdvance = createMockMember({
      status: 'PAID',
      dueAmount: 0,
      planFee: 500,
      advanceCredit: 500,
      nextDueDate: '2026-12-11',
    });
    const absentMember = createMockMember({
      status: 'PAID',
      dueAmount: 0,
      isAbsent: true,
      nextDueDate: '2026-12-11',
    });

    expect(getDaysUntilNextDue(dueIn2Days, refDate)).toBe(2);
    expect(isMemberDueSoon(dueIn2Days, mockSettings, 3, refDate)).toBe(true);
    expect(isMemberDueSoon(dueToday, mockSettings, 3, refDate)).toBe(true);
    expect(isMemberDueSoon(dueIn4Days, mockSettings, 3, refDate)).toBe(false);
    expect(isMemberDueSoon(alreadyPending, mockSettings, 3, refDate)).toBe(false);
    expect(isMemberDueSoon(coveredByAdvance, mockSettings, 3, refDate)).toBe(false);
    expect(isMemberDueSoon(absentMember, mockSettings, 3, refDate)).toBe(false);
  });
});

function statusTextCheck(text: string): boolean {
  return text === 'Due ₹300';
}

describe('Settled Pending Due Slip Pruning', () => {
  it('removes 4 Dec Pending due slip once paid in full while keeping Cleared & Refund audit history', () => {
    const history = [
      {
        id: 'H-ACCRUE-DEC',
        monthYear: 'December 2026',
        date: '04 Dec 2026',
        status: 'Pending' as const,
        details: '04 Dec • Plan Fee Accrued for December 2026 (₹500)',
        amount: 0,
        totalFee: 500,
        remainingBalance: 500,
      },
      {
        id: 'HIS-REF-OLD',
        monthYear: 'November 2026',
        date: '10 Nov 2026',
        status: 'Pending' as const,
        details: 'Payment Refunded: ₹500 (RG-1001) - Mistake',
        amount: 0,
        totalFee: 500,
        remainingBalance: 500,
        receiptNumber: 'RG-1001',
      },
      {
        id: 'HIS-NOV',
        monthYear: 'November 2026',
        date: '04 Nov 2026',
        status: 'Cleared' as const,
        details: '1 Month Plan fee cleared',
        amount: 500,
        totalFee: 500,
        remainingBalance: 0,
      },
    ];

    const cleaned = pruneSettledPendingHistory(history, 0, 'December 2026');
    expect(cleaned.map((h) => h.id)).toEqual(['HIS-REF-OLD', 'HIS-NOV']);
  });

  it('prunes redundant accrual slip during partial payment and cleans settled legacy history in migrateToV3', () => {
    const partialPruned = pruneSettledPendingHistory(
      [
        {
          id: 'H-ACCRUE-DEC',
          monthYear: 'December 2026',
          date: '04 Dec 2026',
          status: 'Pending',
          details: 'Plan Fee Accrued',
          amount: 0,
          totalFee: 500,
          remainingBalance: 500,
        },
        {
          id: 'HIS-NOV',
          monthYear: 'November 2026',
          date: '04 Nov 2026',
          status: 'Cleared',
          details: 'Cleared',
          amount: 500,
          totalFee: 500,
          remainingBalance: 0,
        },
      ],
      300,
      'December 2026'
    );
    expect(partialPruned.map((h) => h.id)).toEqual(['HIS-NOV']);

    const migrated = migrateToV3({
      members: [
        {
          id: 'M-1',
          fullName: 'Vikram',
          phone: '9876543210',
          initials: 'V',
          status: 'PAID',
          dueStatusText: 'Fees Cleared',
          dueAmount: 0,
          plan: '1 Month Plan',
          planFee: 500,
          totalPaid: 500,
          joinedDate: '04 Nov 2026',
          nextDueDate: '2027-01-04',
          history: [
            {
              id: 'H-ACCRUE-OLD',
              monthYear: 'December 2026',
              date: '04 Dec 2026',
              status: 'Pending',
              details: '04 Dec • Plan Fee Accrued',
              amount: 0,
              totalFee: 500,
              remainingBalance: 500,
            },
            {
              id: 'HIS-CLEARED-DEC',
              monthYear: 'December 2026',
              date: '05 Dec 2026',
              status: 'Cleared',
              details: 'Fee cleared',
              amount: 500,
              totalFee: 500,
              remainingBalance: 0,
            },
          ],
        },
      ],
      payments: [],
      settings: mockSettings,
    });
    expect(migrated.members[0].history.map((h) => h.id)).toEqual(['HIS-CLEARED-DEC']);
  });
});