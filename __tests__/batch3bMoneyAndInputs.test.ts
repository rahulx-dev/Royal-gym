import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

import * as format from '../src/utils/format';
import * as billing from '../src/utils/billing';
import { GymSettings, Member } from '../src/types';

const TEST_SETTINGS: GymSettings = {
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
  whatsAppTemplate: 'Hello {name}, due {amount}',
  plans: [
    { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'p2', name: 'Free Trial', durationMonths: 1, fee: 0 },
  ],
};

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf8');
}

describe('Batch 3B Reproduction — Shared Money Parser, Free ₹0 Plans, Caps & Phone Paste', () => {
  it('H9 + H10 + L3: parseMoneyInput prevents 500.50 -> 50050 inflation, rejects Infinity/NaN/huge amounts, and sanitizeMoneyInputText preserves decimals', () => {
    const parseMoney = (format as Record<string, unknown>).parseMoneyInput as
      | ((raw: string | number, opts?: { allowZero?: boolean; maxAmount?: number }) => number | null)
      | undefined;
    const sanitizeMoney = (format as Record<string, unknown>).sanitizeMoneyInputText as
      | ((raw: string) => string)
      | undefined;

    expect(typeof parseMoney).toBe('function');
    expect(typeof sanitizeMoney).toBe('function');

    expect(sanitizeMoney!('500.50')).toBe('500.50');
    expect(sanitizeMoney!('abc12.3456')).toBe('12.34');
    expect(parseMoney!('500.50')).toBe(501);
    expect(parseMoney!('500.40')).toBe(500);
    expect(parseMoney!('0', { allowZero: true })).toBe(0);
    expect(parseMoney!('0', { allowZero: false })).toBeNull();
    expect(parseMoney!(Infinity)).toBeNull();
    expect(parseMoney!('1e400')).toBeNull();
    expect(parseMoney!(NaN)).toBeNull();
    expect(parseMoney!('999999999999')).toBeNull();
  });

  it('L7: formatRupees guards non-finite numbers and getWhatsAppReminderMessage is immune to $-pattern replacement', () => {
    expect(format.formatRupees(Infinity)).toBe('₹0');
    expect(format.formatRupees(-Infinity)).toBe('₹0');
    expect(format.formatRupees(NaN)).toBe('₹0');

    const msg = format.getWhatsAppReminderMessage(
      'Rohan $& $1',
      500,
      'Gym $` Test',
      'Hi {name}, pay {amount} to {gym}'
    );
    expect(msg).toBe('Hi Rohan $& $1, pay ₹500 to Gym $` Test');
  });

  it('H11 + L4: free ₹0 plan stays ₹0 (never reverts to ₹500) and settles any prior due against existing advance', () => {
    const resolveFee = (billing as Record<string, unknown>).resolveEffectivePlanFee as
      | ((planFee: unknown, fallback?: unknown) => number)
      | undefined;
    expect(typeof resolveFee).toBe('function');
    expect(resolveFee!(0, 500)).toBe(0);
    expect(resolveFee!(undefined, 600)).toBe(600);

    const freeMember: Member = {
      id: 'M-FREE',
      fullName: 'Complimentary Member',
      phone: '9876543210',
      initials: 'CM',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: 'Free Trial',
      planFee: 0,
      totalPaid: 0,
      joinedDate: '01 Nov 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-11-01',
      nextDueDate: '2026-12-01',
      lastBilledPeriod: 'November 2026',
      history: [],
    };

    const status = billing.computeMemberDueStatus(
      freeMember,
      TEST_SETTINGS,
      new Date('2026-12-10T10:00:00.000Z')
    );
    expect(status.dueAmount).toBe(0);
    expect(status.status).toBe('PAID');

    // L4: free member with unpaid prior due=200 and advanceCredit=200 consumes advance instead of staying stuck
    const freeWithPriorDue: Member = {
      ...freeMember,
      dueAmount: 200,
      advanceCredit: 200,
      status: 'PENDING',
    };
    const rolled = billing.processRecurringBilling(
      [freeWithPriorDue],
      TEST_SETTINGS,
      () => 'RG-FREE-1',
      new Date('2026-12-10T10:00:00.000Z')
    );
    expect(rolled.updatedMembers[0].dueAmount).toBe(0);
    expect(rolled.updatedMembers[0].advanceCredit).toBeUndefined();
  });

  it('M13: shouldConfirmPaymentAmount flags large overpayments even when memberDue is 0', () => {
    const shouldConfirm = (billing as Record<string, unknown>).shouldConfirmPaymentAmount as
      | ((params: { amount: number; memberDue: number; netPlanFee: number }) => boolean)
      | undefined;
    expect(typeof shouldConfirm).toBe('function');
    expect(shouldConfirm!({ amount: 600, memberDue: 500, netPlanFee: 500 })).toBe(true);
    expect(shouldConfirm!({ amount: 500, memberDue: 0, netPlanFee: 500 })).toBe(false);
    expect(shouldConfirm!({ amount: 999999, memberDue: 0, netPlanFee: 500 })).toBe(true);
  });

  it('M14: mobile phone inputs allow pasting +91 / 0-prefixed numbers (no maxLength={10} truncation)', () => {
    for (const file of [
      'components/AddMemberModal.tsx',
      'components/FirstRunSetupModal.tsx',
      'app/member/[id].tsx',
    ]) {
      expect(readSrc(file)).not.toContain('maxLength={10}');
    }
  });
});
