import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import * as billing from '../src/utils/billing';
import { Member, GymSettings, PaymentTransaction } from '../src/types';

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
  plans: [{ id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 }],
};

describe('Refund Advance Payment Loss Bug', () => {
  it('correctly adds to dueAmount when refunding an advance payment where rewind is not possible', () => {
    const member: Member = {
      id: 'M1',
      fullName: 'Test Member',
      phone: '9876543210',
      initials: 'TM',
      status: 'PAID',
      dueAmount: 0,
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 1000,
      advanceCredit: 0,
      nextDueDate: undefined,
      history: [],
      admissionFee: 0,
      admissionStatus: 'Paid',
    };

    const targetTxn: PaymentTransaction = {
      id: 'TX1',
      receiptNumber: 'R1',
      memberId: 'M1',
      memberName: 'Test Member',
      memberPhone: '9876543210',
      memberInitials: 'TM',
      amount: 500,
      totalFee: 500,
      mode: 'CASH',
      planName: '1 Month Plan',
      periodLabel: 'Nov 2026',
      dateGroup: 'TODAY',
      dateStr: '15 Nov 2026',
      time: '10:00 AM',
      status: 'Completed',
      remainingBalance: 0,
      createdAt: '2026-11-15T10:00:00Z',
      dateConfidence: 'exact',
      previousNextDueDate: '2026-12-01', 
    };

    const res = billing.applyRefundToMember(member, targetTxn, 'Test refund', SETTINGS, new Date('2026-11-15T12:00:00Z'));

    expect(res.totalPaid).toBe(500);
    // Should be 500, lets see if it is 0
    expect(res.dueAmount).toBe(500);
  });
});
