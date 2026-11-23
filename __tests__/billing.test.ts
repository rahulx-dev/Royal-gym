import { describe, it, expect } from 'vitest';
import {
  computeMemberDueStatus,
  processRecurringBilling,
  calculateCustomPaymentDues,
  parsePaymentDate,
} from '../src/utils/billing';
import {
  calculateNextDueDate,
  parseFlexibleDate,
  migrateToV3,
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

function statusTextCheck(text: string): boolean {
  return text === 'Due ₹300';
}