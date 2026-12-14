import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
  getPermissionsAsync: vi.fn().mockResolvedValue({ status: 'granted' }),
  requestPermissionsAsync: vi.fn().mockResolvedValue({ status: 'granted' }),
  cancelAllScheduledNotificationsAsync: vi.fn().mockResolvedValue(undefined),
  scheduleNotificationAsync: vi.fn().mockResolvedValue('notif-1'),
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationPriority: { HIGH: 'high' },
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
}));

import * as Notifications from 'expo-notifications';
import { syncDueNotifications } from '../src/services/notificationService';
import * as billing from '../src/utils/billing';
import * as stats from '../src/utils/stats';
import { GymSettings, Member, PaymentReceipt, PaymentTransaction } from '../src/types';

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
    { id: 'p2', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
  ],
};

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf8');
}

describe('Batch 2 Addendum — Bug #1: Monthly Waiver / Wipe Preserves Pending Admission Status', () => {
  it('waiveMemberFee and wipeMemberDue keep admissionStatus Pending and preserve unpaid admission balance when waiving/wiping monthly fee', () => {
    const memberWithPendingAdmission: Member = {
      id: 'M-ADM-PEND',
      fullName: 'Raju Kumar',
      phone: '9876543210',
      initials: 'RK',
      status: 'PENDING',
      dueAmount: 800,
      dueStatusText: 'Due ₹800',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 0,
      joinedDate: '01 Dec 2026',
      admissionFee: 300,
      admissionStatus: 'Pending',
      billingStartDate: '2026-12-01',
      nextDueDate: '2026-12-01',
      lastBilledPeriod: 'November 2026',
      history: [],
    };

    const refDate = new Date('2026-12-14T10:00:00.000Z');
    const applyWaive = (billing as Record<string, any>).applyWaiveToMember;
    const applyWipe = (billing as Record<string, any>).applyWipeDueToMember;

    expect(typeof applyWaive).toBe('function');
    expect(typeof applyWipe).toBe('function');

    const waived = applyWaive(memberWithPendingAdmission, 'December waived', TEST_SETTINGS, refDate);
    expect(waived.dueAmount).toBe(300);
    expect(waived.status).toBe('PENDING');
    expect(waived.admissionStatus).toBe('Pending');

    const wiped = applyWipe(memberWithPendingAdmission, TEST_SETTINGS, refDate);
    expect(wiped.dueAmount).toBe(300);
    expect(wiped.status).toBe('PENDING');
    expect(wiped.admissionStatus).toBe('Pending');

    const contextSrc = readSrc('context/GymContext.tsx');
    expect(contextSrc).toContain('applyWaiveToMember');
    expect(contextSrc).toContain('applyWipeDueToMember');
  });
});

describe('Batch 2 Addendum — Bug #2: Multi-Cycle Waiver Records Separate History Row Per Cycle', () => {
  it('3-cycle overdue member receives 3 separate Waived history rows summing to exact ₹1,500 due', () => {
    const overdue3Cycles: Member = {
      id: 'M-WAIVE-3',
      fullName: 'Mohit Verma',
      phone: '9876543211',
      initials: 'MV',
      status: 'PENDING',
      dueAmount: 1500,
      dueStatusText: 'Due ₹1,500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500,
      joinedDate: '05 Sep 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-09-05',
      nextDueDate: '2026-10-05',
      lastBilledPeriod: 'September 2026',
      history: [],
    };

    const refDate = new Date('2026-12-14T10:00:00.000Z');
    const waived = billing.applyWaiveToMember(
      overdue3Cycles,
      'Admin fee waiver',
      TEST_SETTINGS,
      refDate
    );

    const waivedRows = waived.history.filter((h) => h.status === 'Waived');
    expect(waived.dueAmount).toBe(0);
    expect(waived.nextDueDate).toBe('2027-01-05');
    expect(waivedRows).toHaveLength(3);
    expect(waivedRows.map((h) => h.totalFee)).toEqual([500, 500, 500]);
    expect(waivedRows.map((h) => h.monthYear)).toEqual([
      'December 2026',
      'November 2026',
      'October 2026',
    ]);
  });
});

describe('Batch 2 Addendum — Bug #3: 12-Cycle Accrual Cap Records Explicit Write-Off Audit Entry', () => {
  it('nextDueDate 2024-01-05 on 14 Dec 2026 charges 12 cycles (₹6,000) and logs explicit write-off row for 24 capped cycles (₹12,000)', () => {
    const stale2024Member: Member = {
      id: 'M-CAP-2024',
      fullName: 'Arjun Singh',
      phone: '9876543212',
      initials: 'AS',
      status: 'PENDING',
      dueAmount: 0,
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500,
      joinedDate: '05 Dec 2023',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2023-12-05',
      nextDueDate: '2024-01-05',
      lastBilledPeriod: 'December 2023',
      history: [],
    };

    const refDate = new Date('2026-12-14T10:00:00.000Z');
    const result = billing.processRecurringBilling(
      [stale2024Member],
      TEST_SETTINGS,
      () => 'RG-CAP',
      refDate
    );
    const updated = result.updatedMembers[0];

    expect(updated.dueAmount).toBe(6000);
    expect(updated.nextDueDate).toBe('2027-01-05');

    const writeOffRow = updated.history.find((h) => h.id.startsWith('H-WRITEOFF'));
    expect(writeOffRow).toBeDefined();
    expect(writeOffRow?.totalFee).toBe(12000); // 24 skipped cycles * ₹500
    expect(writeOffRow?.details).toContain('24');
    expect(writeOffRow?.details).toContain('12000');
  });
});

describe('Batch 2 Addendum — Bug #4: Truthful Refund Dialog Copy (Rewind vs Due Increase)', () => {
  it('shows validity-rewind message without fake due increase on future-cycle refund, and due-increase message on due-cycle refund', () => {
    const fn = (billing as Record<string, any>).buildRefundConfirmationContent;
    expect(typeof fn).toBe('function');

    const refDate = new Date('2026-12-15T10:00:00.000Z');
    const futureMember: Member = {
      id: 'M-FUT',
      fullName: 'Deepak Nair',
      phone: '9876543213',
      initials: 'DN',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 1000,
      joinedDate: '01 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-12-01',
      nextDueDate: '2027-02-01',
      lastBilledPeriod: 'January 2027',
      history: [],
    };
    const futureTxn: PaymentTransaction = {
      id: 'TXN-FUT',
      receiptNumber: 'RG-FUT',
      memberId: 'M-FUT',
      memberName: 'Deepak Nair',
      memberPhone: '9876543213',
      memberInitials: 'DN',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '14 Dec 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-12-14T10:00:00.000Z',
      previousNextDueDate: '2027-01-01',
    };
    const futureReceipt: PaymentReceipt = {
      receiptNumber: 'RG-FUT',
      date: '14 Dec 2026',
      time: '10:00 AM',
      memberName: 'Deepak Nair',
      phone: '9876543213',
      memberId: 'M-FUT',
      amount: 500,
      mode: 'UPI',
      plan: '1 Month Plan',
      gymName: 'Royal Gym',
      location: 'Bokaro',
      remainingDue: 0,
    };

    const futureCopy = fn(futureReceipt, futureTxn, futureMember, TEST_SETTINGS, refDate);
    expect(futureCopy.confirmMessage.toLowerCase()).not.toContain('due balance will be increased');
    expect(futureCopy.confirmMessage.toLowerCase()).toContain('rewind');

    // Standard due-cycle refund increases due by ₹500
    const dueCycleTxn: PaymentTransaction = {
      ...futureTxn,
      id: 'TXN-DUE',
      receiptNumber: 'RG-DUE',
      previousNextDueDate: '2026-12-14',
    };
    const dueCycleMember: Member = {
      ...futureMember,
      nextDueDate: '2027-01-14',
      lastBilledPeriod: 'December 2026',
    };
    const dueCopy = fn(
      { ...futureReceipt, receiptNumber: 'RG-DUE' },
      dueCycleTxn,
      dueCycleMember,
      TEST_SETTINGS,
      refDate
    );
    expect(dueCopy.confirmMessage).toContain('₹500');
    expect(dueCopy.confirmMessage.toLowerCase()).toContain('due balance');

    const slipSrc = readSrc('components/ReceiptSlipModal.tsx');
    expect(slipSrc).toContain('buildRefundConfirmationContent');
  });
});

describe('Batch 2 Addendum — Bug #5: CSV Export Total Matches Dashboard Collected Total', () => {
  it('excludes Refunded and Advance Credit amounts from collected Amount column while marking Type clearly', () => {
    const buildCsv = (stats as Record<string, any>).buildLedgerCsvContent;
    expect(typeof buildCsv).toBe('function');

    const samplePayments: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-1001',
        memberId: 'M-1',
        memberName: 'Aman',
        memberPhone: '9876543210',
        memberInitials: 'AM',
        amount: 500,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '09:00 AM',
        status: 'Completed',
        createdAt: '2026-12-14T09:00:00.000Z',
      },
      {
        id: 'TXN-2',
        receiptNumber: 'RG-1002',
        memberId: 'M-2',
        memberName: 'Ravi',
        memberPhone: '9876543211',
        memberInitials: 'RA',
        amount: 1000,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '10:00 AM',
        status: 'Completed',
        createdAt: '2026-12-14T10:00:00.000Z',
      },
      {
        id: 'TXN-3',
        receiptNumber: 'RG-1003',
        memberId: 'M-3',
        memberName: 'Sita',
        memberPhone: '9876543212',
        memberInitials: 'SI',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '11:00 AM',
        status: 'Refunded',
        createdAt: '2026-12-14T11:00:00.000Z',
      },
      {
        id: 'TXN-4',
        receiptNumber: 'RG-1004',
        memberId: 'M-4',
        memberName: 'Neha',
        memberPhone: '9876543213',
        memberInitials: 'NE',
        amount: 500,
        mode: 'UPI',
        subMode: 'Advance Credit',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '12:00 PM',
        status: 'Completed',
        createdAt: '2026-12-14T12:00:00.000Z',
      },
    ];

    const computedStats = stats.calculateFinancialStats([], samplePayments, new Date('2026-12-14'));
    expect(computedStats.totalCollected).toBe(1500);

    const csv = buildCsv(samplePayments) as string;
    const lines = csv.trim().split('\n');
    expect(lines.length).toBe(5); // header + 4 rows
    const headerCols = lines[0].split(',');
    const amtIdx = headerCols.indexOf('Amount');
    expect(amtIdx).toBeGreaterThan(-1);

    const csvCollectedSum = lines.slice(1).reduce((acc, row) => {
      const cols = row.split(',');
      return acc + Number(cols[amtIdx]);
    }, 0);
    expect(csvCollectedSum).toBe(computedStats.totalCollected); // 1500 === 1500
    expect(csv).toContain('Advance Credit');
    expect(csv).toContain('Refunded');

    const settingsSrc = readSrc('app/(tabs)/settings.tsx');
    expect(settingsSrc).toContain('buildLedgerCsvContent');
  });
});

describe('Batch 2 Addendum — Bug #6: Lock-Screen Notification Hides Member Name & Amount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses generic lock-screen message without member names or rupee amounts', async () => {
    const dueMember: Member = {
      id: 'M-PRIV',
      fullName: 'Secret Client Name',
      phone: '9876543210',
      initials: 'SC',
      status: 'PENDING',
      dueAmount: 1500,
      dueStatusText: 'Due ₹1,500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 0,
      joinedDate: '01 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      nextDueDate: '2099-01-01',
      history: [],
    };

    await syncDueNotifications([dueMember], true, '08:00 AM', 'Royal Gym', true);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    const callArg = vi.mocked(Notifications.scheduleNotificationAsync).mock.calls[0][0];
    expect(callArg.content.body).not.toContain('Secret Client Name');
    expect(callArg.content.body).not.toContain('1500');
    expect(callArg.content.body).not.toContain('₹');
    expect(callArg.content.body?.toLowerCase()).toContain('membership fees are due');
  });
});

describe('Batch 2 Addendum — Bug #7: wipeMemberDue Preserves HIS-REF Refund Audit Rows', () => {
  it('after payment -> refund -> wipeMemberDue, refund audit row HIS-REF stays intact in history', () => {
    const paidMember: Member = {
      id: 'M-WIPE-REF',
      fullName: 'Sunil Pal',
      phone: '9876543214',
      initials: 'SP',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500,
      joinedDate: '01 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-12-01',
      nextDueDate: '2027-01-01',
      lastBilledPeriod: 'December 2026',
      history: [],
    };
    const paidTxn: PaymentTransaction = {
      id: 'TXN-WIPE-REF',
      receiptNumber: 'RG-WR1',
      memberId: 'M-WIPE-REF',
      memberName: 'Sunil Pal',
      memberPhone: '9876543214',
      memberInitials: 'SP',
      amount: 500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '01 Dec 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-12-01T10:00:00.000Z',
      previousNextDueDate: '2026-12-01',
    };

    const refDate = new Date('2026-12-14T10:00:00.000Z');
    const refunded = billing.applyRefundToMember(
      paidMember,
      paidTxn,
      'Payment bounced',
      TEST_SETTINGS,
      refDate
    );
    expect(refunded.dueAmount).toBe(500);
    expect(refunded.history.some((h) => h.id.startsWith('HIS-REF'))).toBe(true);

    const wiped = billing.applyWipeDueToMember(refunded, TEST_SETTINGS, refDate);
    expect(wiped.dueAmount).toBe(0);
    const refundAuditRow = wiped.history.find((h) => h.id.startsWith('HIS-REF'));
    expect(refundAuditRow).toBeDefined();
    expect(refundAuditRow?.details).toContain('Payment Refunded');
  });
});

describe('Batch 2 Addendum — Bug #8: Single Source of Truth for App Version', () => {
  it('VERSION file, app.json, package.json, and settings screen all use one consistent version', () => {
    const versionFile = fs.readFileSync(path.resolve(__dirname, '../VERSION'), 'utf8').trim();
    const appJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../app.json'), 'utf8'));
    const pkgJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
    const settingsSrc = readSrc('app/(tabs)/settings.tsx');

    expect(versionFile).toBe(appJson.expo.version);
    expect(pkgJson.version).toBe(appJson.expo.version);
    expect(settingsSrc).not.toContain('Version 1.0.5');
    expect(settingsSrc).toContain('APP_VERSION');
  });
});

describe('Batch 2 Addendum — Bug #9: Payments Tab Counts & Clear Label Reconciliation', () => {
  it('reconciles UPI + Cash + Refunded/Advance counts and uses explicit All Logs label when non-cash/refunded entries exist', () => {
    const fn = (stats as Record<string, any>).buildPaymentTabSummary;
    expect(typeof fn).toBe('function');

    const txns: PaymentTransaction[] = [
      {
        id: 'P-1',
        receiptNumber: 'RG-1',
        memberId: 'M-1',
        memberName: 'A',
        memberPhone: '9876543210',
        memberInitials: 'A',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '10:00 AM',
        status: 'Completed',
      },
      {
        id: 'P-2',
        receiptNumber: 'RG-2',
        memberId: 'M-2',
        memberName: 'B',
        memberPhone: '9876543211',
        memberInitials: 'B',
        amount: 500,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '11:00 AM',
        status: 'Completed',
      },
      {
        id: 'P-3',
        receiptNumber: 'RG-3',
        memberId: 'M-3',
        memberName: 'C',
        memberPhone: '9876543212',
        memberInitials: 'C',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '12:00 PM',
        status: 'Refunded',
      },
      {
        id: 'P-4',
        receiptNumber: 'RG-4',
        memberId: 'M-4',
        memberName: 'D',
        memberPhone: '9876543213',
        memberInitials: 'D',
        amount: 500,
        mode: 'UPI',
        subMode: 'Advance Credit',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '01:00 PM',
        status: 'Completed',
      },
    ];

    const summary = fn(txns);
    expect(summary.allCount).toBe(4);
    expect(summary.upiCount).toBe(1);
    expect(summary.cashCount).toBe(1);
    expect(summary.adjustedCount).toBe(2);
    expect(summary.upiCount + summary.cashCount + summary.adjustedCount).toBe(summary.allCount);
    expect(summary.allTabLabel).toBe('All Logs');

    const cleanOnlySummary = fn(txns.slice(0, 2));
    expect(cleanOnlySummary.allTabLabel).toBe('All');
    expect(cleanOnlySummary.adjustedCount).toBe(0);

    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    expect(paymentsSrc).toContain('buildPaymentTabSummary');
  });
});

describe('Batch 2 Addendum — Bug #10: Auto-Switch Members Filter to ALL When Last Archived Member Is Restored', () => {
  it('switches filter from ARCHIVED back to ALL automatically when archivedCount reaches 0', () => {
    const fn = (stats as Record<string, any>).resolveEffectiveMemberFilter;
    expect(typeof fn).toBe('function');

    expect(fn('ARCHIVED', 1)).toBe('ARCHIVED');
    expect(fn('ARCHIVED', 0)).toBe('ALL');
    expect(fn('PENDING', 0)).toBe('PENDING');

    const membersSrc = readSrc('app/(tabs)/members.tsx');
    expect(membersSrc).toContain('resolveEffectiveMemberFilter');
  });
});

describe('Batch 2 Addendum — Bug #11: Automatic Midnight Date-Rollover Refresh', () => {
  it('computes exact ms until next local midnight (+1s buffer) and schedules rollover refresh in GymContext', () => {
    const fn = (billing as Record<string, any>).computeMsUntilNextLocalMidnight;
    expect(typeof fn).toBe('function');

    const lateNight = new Date(2026, 11, 14, 23, 59, 30, 0);
    expect(fn(lateNight)).toBe(31_000); // 30s to 00:00:00 + 1s buffer

    const midday = new Date(2026, 11, 14, 12, 0, 0, 0);
    expect(fn(midday)).toBe(12 * 3600 * 1000 + 1000);

    const contextSrc = readSrc('context/GymContext.tsx');
    expect(contextSrc).toContain('computeMsUntilNextLocalMidnight');
  });
});
