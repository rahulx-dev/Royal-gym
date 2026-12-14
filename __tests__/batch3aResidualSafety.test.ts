import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockDb = {
  execAsync: vi.fn().mockResolvedValue(undefined),
  runAsync: vi.fn().mockResolvedValue(undefined),
  getAllAsync: vi.fn(),
  getFirstAsync: vi.fn(),
  withExclusiveTransactionAsync: vi.fn(),
};

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(async () => mockDb),
}));

vi.mock('expo-file-system', () => ({
  File: class {},
  FileMode: { ReadOnly: 'r', WriteOnly: 'w', Truncate: 'wt', Append: 'wa', ReadWrite: 'rw' },
}));

import * as sqliteStorage from '../src/utils/sqliteStorage';
import * as backup from '../src/utils/backup';
import * as billing from '../src/utils/billing';
import { GymSettings, Member, PaymentTransaction } from '../src/types';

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

describe('Batch 3A Reproduction — Residual & Audit Verification Fixes', () => {
  beforeEach(() => {
    sqliteStorage.resetSqliteTrackingForTests();
    vi.clearAllMocks();
    mockDb.execAsync.mockResolvedValue(undefined);
    mockDb.runAsync.mockResolvedValue(undefined);
    mockDb.getFirstAsync.mockResolvedValue({ cnt: 0 });
  });

  it('C1-RESIDUAL: preserves corrupt raw settings string instead of losing it silently on recovery', async () => {
    mockDb.getAllAsync.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM meta')) {
        return [
          { key: 'initialized', value: 'true' },
          { key: 'settings', value: '{corrupt-settings-raw' },
        ];
      }
      if (sql.includes('FROM members')) {
        return [
          {
            id: 'M-1',
            sort_order: 0,
            payload_json: JSON.stringify({ id: 'M-1', fullName: 'Member A', dueAmount: 0 }),
          },
        ];
      }
      return [];
    });

    const res = await sqliteStorage.readDatabaseEnvelopeFromSqlite();
    expect(res.status).toBe('ok');
    expect(res.settingsCorrupt).toBe(true);
    expect((res as { corruptSettingsRaw?: string }).corruptSettingsRaw).toBe('{corrupt-settings-raw');
    expect(mockDb.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('INSERT OR REPLACE INTO meta'),
      expect.arrayContaining(['settings_corrupt_backup', '{corrupt-settings-raw'])
    );
  });

  it('C2-RESIDUAL: persistPreRestoreSafetySnapshot aborts when writing pre-restore safety snapshot fails', async () => {
    const persistSnapshot = (backup as Record<string, unknown>).persistPreRestoreSafetySnapshot as
      | ((writer: () => Promise<void>) => Promise<void>)
      | undefined;

    expect(typeof persistSnapshot).toBe('function');
    await expect(
      persistSnapshot!(async () => {
        throw new Error('ENOSPC: disk full');
      })
    ).rejects.toThrow(/safety backup/i);
  });

  it('H2-RESIDUAL: refunding Advance Credit auto-renewal that settled prior due restores BOTH advance and prior due', () => {
    const memberWithPriorDueAndAdvance: Member = {
      id: 'M-H2-REC',
      fullName: 'Member H2',
      phone: '9876543210',
      initials: 'MH',
      status: 'PENDING',
      dueAmount: 100,
      dueStatusText: 'Due ₹100',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 900,
      joinedDate: '01 Nov 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      advanceCredit: 600,
      billingStartDate: '2026-11-01',
      nextDueDate: '2026-12-01',
      lastBilledPeriod: 'November 2026',
      history: [],
    };

    const refDate = new Date('2026-12-05T10:00:00.000Z');
    const billed = billing.processRecurringBilling(
      [memberWithPriorDueAndAdvance],
      TEST_SETTINGS,
      () => 'RG-ADV-1',
      refDate
    );

    const renewed = billed.updatedMembers[0];
    const autoTxn = billed.newTransactions[0];
    expect(renewed.dueAmount).toBe(0);
    expect(renewed.advanceCredit).toBeUndefined(); // 600 consumed (100 prior due + 500 cycle)
    expect(autoTxn.amount).toBe(600);
    expect((autoTxn as PaymentTransaction & { settledPriorDue?: number }).settledPriorDue).toBe(100);

    const afterRefund = billing.applyRefundToMember(
      renewed,
      autoTxn,
      'Cancelled auto-renewal',
      TEST_SETTINGS,
      refDate
    );

    // Exact pre-accrual state restored: dueAmount = 100, advanceCredit = 600 (NOT due=0, advance=600)
    expect(afterRefund.dueAmount).toBe(100);
    expect(afterRefund.advanceCredit).toBe(600);
  });

  it('H1-RESIDUAL + L1-RESIDUAL: refund uses cycleUnitFee recorded at payment time and rewindDueDate honors preferredDay', () => {
    // L1: Feb 28 with preferredDay 31 rewinds to Jan 31
    expect(
      (billing.rewindDueDate as (iso: string, months: number, preferredDay?: number) => string | undefined)(
        '2026-02-28',
        1,
        31
      )
    ).toBe('2026-01-31');

    // H1: Paid ₹1,500 when net fee was ₹500 (3 cycles -> 2027-03-31). Later edited fee to ₹1,000.
    // Refunding the ₹1,500 txn must rewind all 3 cycles back to 2026-12-31 using cycleUnitFee=500.
    const editedFeeMember: Member = {
      id: 'M-H1-RATE',
      fullName: 'Member H1',
      phone: '9876543211',
      initials: 'MH',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 1000, // Raised AFTER payment!
      totalPaid: 2000,
      joinedDate: '31 Oct 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-10-31',
      nextDueDate: '2027-03-31',
      lastBilledPeriod: 'February 2027',
      history: [],
    };
    const oldRateTxn: PaymentTransaction & { cycleUnitFee?: number } = {
      id: 'TXN-H1',
      receiptNumber: 'RG-H1',
      memberId: 'M-H1-RATE',
      memberName: 'Member H1',
      memberPhone: '9876543211',
      memberInitials: 'MH',
      amount: 1500,
      mode: 'UPI',
      dateGroup: 'TODAY',
      dateStr: '10 Dec 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-12-10T10:00:00.000Z',
      previousNextDueDate: '2026-12-31',
      previousLastBilledPeriod: 'November 2026',
      cycleUnitFee: 500,
    };

    const refunded = billing.applyRefundToMember(
      editedFeeMember,
      oldRateTxn,
      'Refund multi-cycle at old rate',
      TEST_SETTINGS,
      new Date('2026-12-12T10:00:00.000Z')
    );

    expect(refunded.nextDueDate).toBe('2026-12-31');
    expect(refunded.dueAmount).toBe(0);
    expect(refunded.advanceCredit).toBeUndefined();
  });

  it('M4 / A1-RESIDUAL: waive and wipe preserve unpaid Pending admission fee amount and prevent double-benefit', () => {
    const payLaterMember: Member = {
      id: 'M-ADM-800',
      fullName: 'Pay Later Member',
      phone: '9876543212',
      initials: 'PL',
      status: 'PENDING',
      dueAmount: 800, // ₹500 monthly + ₹300 admission
      dueStatusText: 'Due ₹800',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 0,
      joinedDate: '01 Dec 2026',
      admissionFee: 300,
      admissionStatus: 'Pending',
      pausedDueAmount: 800,
      billingStartDate: '2026-12-01',
      nextDueDate: '2026-12-01',
      lastBilledPeriod: 'December 2026',
      history: [],
    };

    const refDate = new Date('2026-12-14T10:00:00.000Z');
    const waived = billing.applyWaiveToMember(payLaterMember, 'Waive Dec', TEST_SETTINGS, refDate);
    expect(waived.dueAmount).toBe(300);
    expect(waived.status).toBe('PENDING');
    expect(waived.admissionStatus).toBe('Pending');
    expect(waived.pausedDueAmount).toBeUndefined();

    const wiped = billing.applyWipeDueToMember(payLaterMember, TEST_SETTINGS, refDate);
    expect(wiped.dueAmount).toBe(300);
    expect(wiped.status).toBe('PENDING');
    expect(wiped.admissionStatus).toBe('Pending');

    // Double-benefit guard: due=500 + stale advance=500 must not leave advance untouched while wiping due
    const dueWithAdvanceMember: Member = {
      ...payLaterMember,
      dueAmount: 500,
      admissionFee: 0,
      admissionStatus: 'Paid',
      advanceCredit: 500,
      pausedDueAmount: undefined,
    };
    const waivedWithAdv = billing.applyWaiveToMember(
      dueWithAdvanceMember,
      'Waive check',
      TEST_SETTINGS,
      refDate
    );
    expect(waivedWithAdv.dueAmount).toBe(0);
    expect(waivedWithAdv.advanceCredit).toBeUndefined();
  });

  it('M1-RESIDUAL: 12-cycle arrears cap bills the MOST RECENT 12 cycles (2026) and writes off OLDER 2024-2025 cycles accurately', () => {
    const stale2024Member: Member = {
      id: 'M-CAP-RECENT',
      fullName: 'Stale Member',
      phone: '9876543213',
      initials: 'SM',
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
      () => 'RG-CAP2',
      refDate
    );

    const updated = result.updatedMembers[0];
    const writeOff = updated.history.find((h) => h.id.startsWith('H-WRITEOFF'));
    expect(updated.dueAmount).toBe(6000);
    expect(writeOff?.totalFee).toBe(12000);
    // Must accurately reflect that 2024..2025 (older cycles) were written off, and 2026 (recent 12) charged
    expect(writeOff?.details).toContain('Jan 2024');
    expect(writeOff?.details).toContain('Dec 2025');
  });

  it('H19-RESIDUAL: strict backup validation rejects string payment amounts, arbitrary unknown objects without RoyalGym/version, deduplicates IDs, and validates nested settings types', () => {
    // String amount must be filtered out instead of passing `typeof p.amount !== 'number'`
    const withBadPayment = backup.normalizeBackupPayload({
      app: 'RoyalGym',
      version: '3.0',
      members: [
        { id: 'M-1', fullName: 'A' },
        { id: 'M-1', fullName: 'A Duplicate' },
      ],
      payments: [
        { id: 'P-STR', memberId: 'M-1', amount: '500' },
        { id: 'P-OK', memberId: 'M-1', amount: 500 },
      ],
      settings: {
        gymName: 'OK Gym',
        dueDatePolicy: { nestedObject: true },
        absentMonthPolicy: 'invalid-bool',
      },
    });

    expect(withBadPayment.members).toHaveLength(1);
    expect(withBadPayment.payments).toHaveLength(1);
    expect(withBadPayment.payments[0].id).toBe('P-OK');
    expect(typeof withBadPayment.settings.dueDatePolicy).toBe('string');
    expect(typeof withBadPayment.settings.absentMonthPolicy).toBe('boolean');

    // Arbitrary random object with members=[] and NO app/version metadata must fail
    expect(() =>
      backup.normalizeBackupPayload({
        members: [],
        randomField: true,
      })
    ).toThrow();
  });
});
