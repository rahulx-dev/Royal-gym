import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  resolveReceiptValidityPeriod,
  buildReceiptFromHistoryItem,
} from '../src/utils/billing';
import { Member, GymSettings, PaymentTransaction } from '../src/types';

const baseSettings = {
  gymName: 'Royal Gym',
  location: 'Main Road',
  gymAddress: 'Main Road',
  ownerName: 'Owner',
  phone: '9876543210',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: false,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: '',
  plans: [],
} as unknown as GymSettings;

const readSrc = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), 'src', rel), 'utf8');

const member: Member = {
  id: 'M-HIST',
  fullName: 'History Member',
  phone: '9876543210',
  initials: 'HM',
  status: 'PAID',
  dueAmount: 0,
  dueStatusText: 'Fees Cleared',
  plan: '1 Month Plan',
  planFee: 500,
  totalPaid: 3000,
  joinedDate: '05 Jan 2026',
  billingStartDate: '2026-01-05',
  nextDueDate: '2027-01-05',
  admissionFee: 0,
  admissionStatus: 'Paid',
  history: [],
};

const oldTxn: PaymentTransaction = {
  id: 'TXN-OLD',
  receiptNumber: 'RG-2026-0003',
  memberId: member.id,
  memberName: member.fullName,
  memberPhone: member.phone,
  memberInitials: member.initials,
  amount: 500,
  totalFee: 500,
  mode: 'CASH',
  dateGroup: 'EARLIER',
  dateStr: '05 Jun 2026',
  time: '10:00 AM',
  status: 'Completed',
  remainingBalance: 0,
  createdAt: '2026-06-05T10:00:00.000Z',
  previousNextDueDate: '2026-06-05',
};

describe('Cycle 6: historical receipts keep their own validity period', () => {
  it('rebuilds the paid cycle from the transaction anchor, not the current nextDueDate', () => {
    // Member later renewed up to 05 Jan 2027, but the Jun 2026 txn paid 05 Jun -> 05 Jul 2026.
    expect(
      resolveReceiptValidityPeriod({
        member,
        matchedTxn: oldTxn,
        durationMonths: 1,
        settings: baseSettings,
      })
    ).toBe('05 Jun 2026 to 05 Jul 2026');
  });

  it('multi-month plans use the transaction anchor with month-end clamping', () => {
    expect(
      resolveReceiptValidityPeriod({
        member,
        matchedTxn: { previousNextDueDate: '2026-01-31' },
        durationMonths: 3,
        settings: baseSettings,
      })
    ).toBe('31 Jan 2026 to 30 Apr 2026');
  });

  it('falls back to the current cycle when no transaction anchor exists', () => {
    expect(
      resolveReceiptValidityPeriod({
        member,
        durationMonths: 1,
        settings: baseSettings,
      })
    ).toBe('05 Dec 2026 to 05 Jan 2027');
  });

  it('buildReceiptFromHistoryItem uses the matched transaction anchor for old receipts', () => {
    const receipt = buildReceiptFromHistoryItem({
      item: {
        id: 'H-OLD',
        monthYear: 'June 2026',
        date: '05 Jun 2026',
        status: 'Cleared',
        details: 'Monthly Fee Paid',
        amount: 500,
        totalFee: 500,
        remainingBalance: 0,
        receiptNumber: 'RG-2026-0003',
      },
      member,
      settings: baseSettings,
      payments: [oldTxn],
    });

    expect(receipt.validityPeriod).toBe('05 Jun 2026 to 05 Jul 2026');
  });

  it('member detail and payments screens use the transaction anchor for receipts', () => {
    expect(readSrc('app/member/[id].tsx')).toContain('resolveReceiptValidityPeriod(');
    expect(readSrc('app/(tabs)/payments.tsx')).toContain('resolveReceiptValidityPeriod(');
  });
});

describe('Cycle 6: WhatsApp reminder uses gym monthlyFee as fallback', () => {
  it('reminder modal resolves next fee with the settings monthlyFee fallback', () => {
    const waSrc = readSrc('components/WhatsAppReminderModal.tsx');
    expect(waSrc).toContain('resolveEffectivePlanFee(member.planFee, monthlyFee)');
    expect(waSrc).toContain('monthlyFee?: number;');
  });

  it('all WhatsAppReminderModal callers pass monthlyFee from settings', () => {
    for (const rel of [
      'app/member/[id].tsx',
      'app/(tabs)/members.tsx',
      'app/(tabs)/index.tsx',
    ]) {
      expect(readSrc(rel)).toContain('monthlyFee={settings.monthlyFee}');
    }
  });
});
