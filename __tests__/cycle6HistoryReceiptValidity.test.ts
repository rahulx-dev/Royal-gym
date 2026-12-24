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

const makeTxn = (overrides: Partial<PaymentTransaction>): PaymentTransaction => ({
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
  previousNextDueDate: '2026-07-05',
  ...overrides,
});

describe('Cycle 6: historical receipts keep their own validity period', () => {
  it('accrued-due settlement: anchor was already stepped forward, paid cycle ends at the anchor', () => {
    // Member later renewed up to 05 Jan 2027, but the Jun 2026 payment settled the
    // accrued cycle whose anchor was 05 Jul 2026 (cycle 05 Jun -> 05 Jul 2026).
    expect(
      resolveReceiptValidityPeriod({
        member,
        matchedTxn: makeTxn({}),
        durationMonths: 1,
        settings: baseSettings,
      })
    ).toBe('05 Jun 2026 to 05 Jul 2026');
  });

  it('does not use the member current nextDueDate for old receipts', () => {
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
      payments: [makeTxn({})],
    });

    expect(receipt.validityPeriod).toBe('05 Jun 2026 to 05 Jul 2026');
    expect(receipt.validityPeriod).not.toContain('Dec 2026');
  });

  it('advance payment: no due, the payment buys the next cycle [anchor, anchor + months]', () => {
    const advanceTxn = makeTxn({
      previousNextDueDate: '2026-06-05',
      createdAt: '2026-05-20T10:00:00.000Z',
    });
    expect(
      resolveReceiptValidityPeriod({
        member,
        matchedTxn: advanceTxn,
        durationMonths: 1,
        settings: baseSettings,
        isAdvance: true,
      })
    ).toBe('05 Jun 2026 to 05 Jul 2026');
  });

  it('advance history items are detected from their details text', () => {
    const advanceTxn = makeTxn({
      previousNextDueDate: '2026-06-05',
      createdAt: '2026-05-20T10:00:00.000Z',
    });
    const receipt = buildReceiptFromHistoryItem({
      item: {
        id: 'H-ADV',
        monthYear: 'May 2026',
        date: '20 May 2026',
        status: 'Cleared',
        details: '1 Month Plan advance payment recorded',
        amount: 500,
        totalFee: 500,
        remainingBalance: 0,
        receiptNumber: 'RG-2026-0003',
      },
      member,
      settings: baseSettings,
      payments: [advanceTxn],
    });

    expect(receipt.validityPeriod).toBe('05 Jun 2026 to 05 Jul 2026');
  });

  it('an anchor that is not in the future on payment day is treated as advanced', () => {
    const sameDayTxn = makeTxn({
      previousNextDueDate: '2026-02-05',
      createdAt: '2026-02-05T10:00:00.000Z',
    });
    expect(
      resolveReceiptValidityPeriod({
        member,
        matchedTxn: sameDayTxn,
        durationMonths: 1,
        settings: baseSettings,
      })
    ).toBe('05 Feb 2026 to 05 Mar 2026');
  });

  it('multi-month advance uses month-end clamping from the joining day', () => {
    const monthEndMember = { ...member, joinedDate: '31 Jan 2026', billingStartDate: '2026-01-31' };
    expect(
      resolveReceiptValidityPeriod({
        member: monthEndMember,
        matchedTxn: makeTxn({
          previousNextDueDate: '2026-01-31',
          createdAt: '2026-01-20T10:00:00.000Z',
        }),
        durationMonths: 3,
        settings: baseSettings,
        isAdvance: true,
      })
    ).toBe('31 Jan 2026 to 30 Apr 2026');
  });

  it('multi-month accrued settlement uses the anchor as cycle end with month-end clamping', () => {
    const monthEndMember = { ...member, joinedDate: '31 Jan 2026', billingStartDate: '2026-01-31' };
    expect(
      resolveReceiptValidityPeriod({
        member: monthEndMember,
        matchedTxn: makeTxn({
          previousNextDueDate: '2026-04-30',
          createdAt: '2026-02-10T10:00:00.000Z',
        }),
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

  it('old receipt keeps its own plan length after the member switches to a longer plan', () => {
    const switchedMember: Member = {
      ...member,
      plan: '3 Months Plan',
      planDurationMonths: 3,
      nextDueDate: '2027-03-05',
    };
    const receipt = buildReceiptFromHistoryItem({
      item: {
        id: 'H-OLD-1M',
        monthYear: 'June 2026',
        date: '05 Jun 2026',
        status: 'Cleared',
        details: 'Monthly Fee Paid',
        amount: 500,
        totalFee: 500,
        remainingBalance: 0,
        receiptNumber: 'RG-2026-0003',
        planName: '1 Month Plan',
      },
      member: switchedMember,
      settings: baseSettings,
      payments: [makeTxn({})],
    });

    // 1-month cycle: 05 Jun -> 05 Jul 2026 (not 05 Apr -> 05 Jul from the new 3-month plan)
    expect(receipt.validityPeriod).toBe('05 Jun 2026 to 05 Jul 2026');
  });

  it('legacy joining receipt without a transaction anchor uses the joining cycle', () => {
    // Restored legacy data: txn has no previousNextDueDate, member has since renewed to Jan 2027.
    const legacyJoinTxn = makeTxn({
      previousNextDueDate: undefined,
      createdAt: '2026-11-10T01:00:00.000Z',
      dateStr: '10 Nov 2026',
    });
    const receipt = buildReceiptFromHistoryItem({
      item: {
        id: 'H-JOIN',
        monthYear: 'November 2026',
        date: '10 Nov 2026',
        status: 'Cleared',
        details: 'Initial payment (1 Month Plan + Admission)',
        amount: 800,
        totalFee: 800,
        remainingBalance: 0,
        receiptNumber: 'RG-2026-1145',
        planName: '1 Month Plan',
      },
      member: {
        ...member,
        joinedDate: '10 Nov 2026',
        billingStartDate: '2026-11-10',
        nextDueDate: '2027-01-10',
      },
      settings: baseSettings,
      payments: [legacyJoinTxn],
    });

    expect(receipt.validityPeriod).toBe('10 Nov 2026 to 10 Dec 2026');
  });

  it('legacy monthly receipt without an anchor uses the receipt month cycle, not the member current cycle', () => {
    expect(
      resolveReceiptValidityPeriod({
        member,
        matchedTxn: makeTxn({ previousNextDueDate: undefined, createdAt: undefined }),
        durationMonths: 1,
        settings: baseSettings,
        periodLabel: 'November 2026',
      })
    ).toBe('05 Nov 2026 to 05 Dec 2026');
  });

  it('legacy monthly receipt without anchor or period still falls back safely', () => {
    expect(
      resolveReceiptValidityPeriod({
        member,
        matchedTxn: makeTxn({ previousNextDueDate: undefined }),
        durationMonths: 1,
        settings: baseSettings,
      })
    ).toBe('05 Dec 2026 to 05 Jan 2027');
  });

  it('receipt validity line can wrap instead of clipping with ellipsis', () => {
    const src = readSrc('components/ReceiptSlipModal.tsx');
    const idx = src.indexOf('{receipt.validityPeriod}');
    expect(idx).toBeGreaterThan(-1);
    const before = src.slice(Math.max(0, idx - 260), idx);
    expect(before).not.toContain('numberOfLines={1}');
  });

  it('member detail and payments screens resolve receipt cycles through the shared helpers', () => {
    expect(readSrc('app/member/[id].tsx')).toContain('buildReceiptFromHistoryItem(');
    expect(readSrc('app/(tabs)/payments.tsx')).toContain('resolveReceiptValidityPeriod(');
    expect(readSrc('app/(tabs)/payments.tsx')).toContain('resolveReceiptDurationMonths(');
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
