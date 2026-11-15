import { describe, it, expect } from 'vitest';
import { Member, GymSettings } from '../src/types';
import {
  advancePaidCycle,
  processRecurringBilling,
  rewindDueDate,
} from '../src/utils/billing';

const MOCK_SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Civil Lines, Delhi',
  gymAddress: 'Civil Lines, Delhi',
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

const REF_DATE = new Date(2026, 10, 15); // 15 Nov 2026
const TODAY_ISO = '2026-11-15';

let seq = 1001;
const reserveReceipt = () => `RG-2026-${seq++}`;

const baseMember = (overrides: Partial<Member>): Member => ({
  id: 'M-1',
  fullName: 'Amit Kumar',
  phone: '9876543210',
  initials: 'AK',
  status: 'PENDING',
  dueAmount: 0,
  dueStatusText: '',
  plan: '1 Month Plan',
  planFee: 500,
  totalPaid: 500,
  joinedDate: '05 Sep 2026',
  admissionFee: 0,
  admissionStatus: 'Paid',
  billingStartDate: '2026-09-05',
  planDurationMonths: 1,
  history: [],
  ...overrides,
});

describe('Refund → re-payment never loses a billing period', () => {
  it('advances exactly one cycle, so the next cycle still accrues', () => {
    // State right after refunding the October payment: anchor rewound, ₹500 owed again.
    const refunded = baseMember({
      dueAmount: 500,
      nextDueDate: '2026-10-05',
      lastBilledPeriod: 'November 2026',
      totalPaid: 0,
    });

    const plan = advancePaidCycle({
      nextDueDate: refunded.nextDueDate,
      todayIso: TODAY_ISO,
      durationMonths: 1,
      dueDatePolicy: MOCK_SETTINGS.dueDatePolicy,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });

    // One cycle paid → 05 Nov, NOT 05 Dec (which skipped 05 Nov – 05 Dec unpaid).
    expect(plan.nextDueDate).toBe('2026-11-05');
    // The payment covers October, so accrual must not treat November as already billed.
    expect(plan.billedPeriod).toBe('October 2026');

    const afterRepay = baseMember({
      dueAmount: 0,
      status: 'PAID',
      nextDueDate: plan.nextDueDate,
      lastBilledPeriod: plan.billedPeriod,
      totalPaid: 500,
    });

    const result = processRecurringBilling(
      [afterRepay],
      MOCK_SETTINGS,
      reserveReceipt,
      REF_DATE
    );
    const settled = result.updatedMembers[0];

    // Exactly the November cycle is billed — the month that was free before the fix.
    expect(settled.dueAmount).toBe(500);
    expect(settled.nextDueDate).toBe('2026-12-05');
  });

  it('keeps multi-cycle arrears billable instead of skipping them', () => {
    const plan = advancePaidCycle({
      nextDueDate: '2026-08-05',
      todayIso: TODAY_ISO,
      durationMonths: 1,
      dueDatePolicy: MOCK_SETTINGS.dueDatePolicy,
      preferredDay: 5,
      currentPeriod: 'November 2026',
    });

    expect(plan.nextDueDate).toBe('2026-09-05');

    const afterPayment = baseMember({
      dueAmount: 0,
      status: 'PAID',
      nextDueDate: plan.nextDueDate,
      lastBilledPeriod: plan.billedPeriod,
    });

    const result = processRecurringBilling(
      [afterPayment],
      MOCK_SETTINGS,
      reserveReceipt,
      REF_DATE
    );

    // Sep, Oct and Nov cycles are all still owed: 3 × ₹500.
    expect(result.updatedMembers[0].dueAmount).toBe(1500);
    expect(result.updatedMembers[0].nextDueDate).toBe('2026-12-05');
  });

  it('rewinds legacy due dates without month overflow', () => {
    expect(rewindDueDate('2026-03-31', 1)).toBe('2026-02-28');
    expect(rewindDueDate('2026-01-15', 1)).toBe('2025-12-15');
    expect(rewindDueDate('2026-11-05', 3)).toBe('2026-08-05');
    expect(rewindDueDate('2026-11-05', 6)).toBe('2026-05-05');
    expect(rewindDueDate('not-a-date', 1)).toBeUndefined();
  });
});
