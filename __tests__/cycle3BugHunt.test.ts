import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import * as billing from '../src/utils/billing';
import { calculateNextDueDate } from '../src/utils/migrations';
import { GymSettings, Member } from '../src/types';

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
  ],
};

const member = (o: Partial<Member> = {}): Member => ({
  id: 'M-P',
  fullName: 'Probe Member',
  phone: '9876543210',
  initials: 'PM',
  status: 'PAID',
  dueAmount: 0,
  dueStatusText: 'Fees Cleared',
  plan: '1 Month Plan',
  planFee: 500,
  totalPaid: 0,
  joinedDate: '01 Nov 2026',
  admissionFee: 0,
  admissionStatus: 'Paid',
  billingStartDate: '2026-11-01',
  nextDueDate: '2026-12-01',
  lastBilledPeriod: 'November 2026',
  history: [],
  ...o,
});

describe('Cycle 3 probe', () => {
  it('P1: settings fee change keeps existing member on old fee', () => {
    const newSettings: GymSettings = {
      ...SETTINGS,
      monthlyFee: 650,
      plans: [
        { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 650 },
        { id: 'p3', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
      ],
    };
    const oldMember = member({ planFee: 450, totalPaid: 450 });
    const res = billing.processRecurringBilling(
      [oldMember],
      newSettings,
      () => 'RG-P1',
      new Date(2026, 11, 2)
    );
    expect(res.updatedMembers[0].dueAmount).toBe(450);
    const status = billing.computeMemberDueStatus(
      oldMember,
      newSettings,
      new Date(2026, 11, 2)
    );
    expect(status.dueAmount).toBe(450);
  });

  it('P2: absent policy ON freezes accrual and resumes with exact numbers', () => {
    const before = member({ totalPaid: 500 });
    const absent = billing.applyToggleMemberAbsent(
      before,
      SETTINGS,
      new Date(2026, 10, 20)
    );
    expect(absent.isAbsent).toBe(true);
    expect(absent.pausedDueAmount).toBe(0);

    const accrued = billing.processRecurringBilling(
      [absent],
      SETTINGS,
      () => 'RG-P2',
      new Date(2026, 11, 14)
    );
    expect(accrued.updatedMembers[0].dueAmount).toBe(0);
    expect(accrued.newTransactions).toHaveLength(0);
    expect(
      billing.computeMemberDueStatus(absent, SETTINGS, new Date(2026, 11, 14)).dueAmount
    ).toBe(0);

    const resumed = billing.applyToggleMemberAbsent(
      absent,
      SETTINGS,
      new Date(2026, 11, 20)
    );
    expect(resumed.isAbsent).toBe(false);
    expect(resumed.dueAmount).toBe(0);
    expect(resumed.nextDueDate).toBe('2027-01-01');

    const dec = billing.processRecurringBilling(
      [resumed],
      SETTINGS,
      () => 'RG-P2B',
      new Date(2026, 11, 20)
    );
    expect(dec.updatedMembers[0].dueAmount).toBe(0);

    const jan = billing.processRecurringBilling(
      [resumed],
      SETTINGS,
      () => 'RG-P2C',
      new Date(2027, 0, 2)
    );
    expect(jan.updatedMembers[0].dueAmount).toBe(500);

    // pre-existing due is preserved while absent
    const withDue = member({ dueAmount: 500, status: 'PENDING', totalPaid: 0 });
    const absentDue = billing.applyToggleMemberAbsent(withDue, SETTINGS, new Date(2026, 10, 20));
    expect(absentDue.pausedDueAmount).toBe(500);
    const frozen = billing.processRecurringBilling(
      [absentDue],
      SETTINGS,
      () => 'RG-P2D',
      new Date(2026, 11, 14)
    );
    expect(frozen.updatedMembers[0].dueAmount).toBe(500);
    const resumedDue = billing.applyToggleMemberAbsent(
      absentDue,
      SETTINGS,
      new Date(2026, 11, 20)
    );
    expect(resumedDue.dueAmount).toBe(500);
  });

  it('P3: legacy member with no stored duration keeps its plan duration on edit', () => {
    const legacy = member({
      plan: '3 Months Plan',
      planFee: 1400,
      planDurationMonths: undefined,
      joinedDate: '01 Sep 2026',
      billingStartDate: '2026-09-01',
      nextDueDate: '2026-12-01',
      lastBilledPeriod: 'November 2026',
      dueAmount: 1400,
      status: 'PENDING',
      totalPaid: 1400,
    });
    const edited = billing.computeMemberEditUpdate(
      legacy,
      {
        fullName: 'Probe Member',
        phone: '9876543210',
        plan: '3 Months Plan',
        planFee: 1400,
        planDurationMonths: 3,
        admissionFee: 0,
        discount: 0,
      },
      SETTINGS,
      new Date(2026, 11, 14)
    );
    expect(edited.planDurationMonths).toBe(3);
    expect(edited.nextDueDate).toBe('2026-12-01');

    const editedNoDurationArg = billing.computeMemberEditUpdate(
      legacy,
      {
        fullName: 'Probe Member',
        phone: '9876543210',
        plan: '3 Months Plan',
        planFee: 1400,
        admissionFee: 0,
        discount: 0,
      },
      SETTINGS,
      new Date(2026, 11, 14)
    );
    expect(editedNoDurationArg.planDurationMonths).toBe(3);
  });

  it('P4: month-end and February due dates stay on the anchor day', () => {
    expect(calculateNextDueDate('2026-01-31', 1, 'Same day as joining date', 31)).toBe(
      '2026-02-28'
    );
    expect(calculateNextDueDate('2026-02-28', 1, 'Same day as joining date', 31)).toBe(
      '2026-03-31'
    );
    expect(calculateNextDueDate('2028-01-31', 1, 'Same day as joining date', 31)).toBe(
      '2028-02-29'
    );

    const janEnd = member({
      joinedDate: '31 Dec 2025',
      billingStartDate: '2025-12-31',
      nextDueDate: '2026-01-31',
      lastBilledPeriod: 'December 2025',
      totalPaid: 0,
    });
    const res = billing.processRecurringBilling(
      [janEnd],
      SETTINGS,
      () => 'RG-P4',
      new Date(2026, 2, 1)
    );
    expect(res.updatedMembers[0].dueAmount).toBe(1000);
    expect(res.updatedMembers[0].nextDueDate).toBe('2026-03-31');
  });

  it('P5: discount is applied each cycle and waiver clears exact due', () => {
    const disc = member({ dueAmount: 0, planFee: 500, discount: 100, nextDueDate: '2026-12-01' });
    const res = billing.processRecurringBilling(
      [disc],
      SETTINGS,
      () => 'RG-P5',
      new Date(2026, 11, 14)
    );
    expect(res.updatedMembers[0].dueAmount).toBe(400);

    const overdue = member({
      nextDueDate: '2026-11-01',
      lastBilledPeriod: 'October 2026',
      dueAmount: 500,
      status: 'PENDING',
    });
    const waived = billing.applyWaiveToMember(overdue, 'Goodwill', SETTINGS, new Date(2026, 11, 14));
    expect(waived.dueAmount).toBe(0);
    expect(waived.waivedPeriods).toBeTruthy();
    const totalWaived = waived.history
      .filter((h) => h.status === 'Waived')
      .reduce((s, h) => s + (h.totalFee || 0), 0);
    expect(totalWaived).toBe(500);
  });
});
