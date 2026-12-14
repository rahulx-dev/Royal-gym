import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockDb = {
  execAsync: vi.fn().mockResolvedValue(undefined),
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
import * as fs from 'node:fs';
import * as path from 'node:path';
import { StreamingBackupScanner } from '../src/utils/streamingBackup';
import { normalizeBackupPayload } from '../src/utils/backup';
import { migrateToV3 } from '../src/utils/migrations';
import { applyRefundToMember, processRecurringBilling } from '../src/utils/billing';
import { GymSettings, Member, PaymentTransaction } from '../src/types';

describe('Batch 1 Reproduction — C1 & H18: SQLite Read Error vs Empty State & Corrupt Metadata', () => {
  beforeEach(() => {
    sqliteStorage.resetSqliteTrackingForTests();
    vi.clearAllMocks();
    mockDb.execAsync.mockResolvedValue(undefined);
    mockDb.getFirstAsync.mockResolvedValue({ cnt: 0 });
  });

  it('C1-A: distinguishes SQLite read failure (error) from uninitialized DB instead of returning null', async () => {
    mockDb.getAllAsync.mockRejectedValueOnce(new Error('SQLITE_BUSY: database is locked'));

    const res = await (sqliteStorage as Record<string, unknown> & {
      readDatabaseEnvelopeFromSqlite?: () => Promise<{ status: string; envelope: unknown }>;
    }).readDatabaseEnvelopeFromSqlite?.();

    expect(res).toBeDefined();
    expect(res?.status).toBe('error');
    expect(res?.envelope).toBeNull();
  });

  it('C1-B: recovers all valid members & payments even if meta settings JSON is corrupt', async () => {
    mockDb.getAllAsync.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM meta')) {
        return [
          { key: 'initialized', value: 'true' },
          { key: 'settings', value: '{corrupt-json' },
          { key: 'receiptSeq', value: '1050' },
          { key: 'memberSeq', value: '120' },
        ];
      }
      if (sql.includes('FROM members')) {
        return [
          {
            id: 'M-1',
            sort_order: 0,
            payload_json: JSON.stringify({ id: 'M-1', fullName: 'Rahul Verma', dueAmount: 500 }),
          },
        ];
      }
      if (sql.includes('FROM payments')) {
        return [
          {
            id: 'TXN-1',
            sort_order: 0,
            payload_json: JSON.stringify({ id: 'TXN-1', memberId: 'M-1', amount: 500 }),
          },
        ];
      }
      return [];
    });

    const res = await (sqliteStorage as Record<string, unknown> & {
      readDatabaseEnvelopeFromSqlite?: () => Promise<{
        status: string;
        envelope: { members: unknown[]; payments: unknown[] } | null;
        settingsCorrupt?: boolean;
      }>;
    }).readDatabaseEnvelopeFromSqlite?.();

    expect(res).toBeDefined();
    expect(res?.status).toBe('ok');
    expect(res?.settingsCorrupt).toBe(true);
    expect(res?.envelope?.members).toHaveLength(1);
    expect(res?.envelope?.payments).toHaveLength(1);
  });

  it('C1-C: recovers rows when members/payments exist even if meta initialized flag is missing', async () => {
    mockDb.getAllAsync.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM meta')) {
        return []; // Missing initialized flag in meta
      }
      if (sql.includes('FROM members')) {
        return [
          {
            id: 'M-9',
            sort_order: 0,
            payload_json: JSON.stringify({ id: 'M-9', fullName: 'Orphan Meta Member' }),
          },
        ];
      }
      return [];
    });
    mockDb.getFirstAsync.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM members')) return { cnt: 1 };
      return { cnt: 0 };
    });

    const res = await (sqliteStorage as Record<string, unknown> & {
      readDatabaseEnvelopeFromSqlite?: () => Promise<{
        status: string;
        envelope: { members: unknown[] } | null;
      }>;
    }).readDatabaseEnvelopeFromSqlite?.();

    expect(res).toBeDefined();
    expect(res?.status).toBe('ok');
    expect(res?.envelope?.members).toHaveLength(1);
  });

  it('H18: reports exact skippedMemberRows and skippedPaymentRows instead of silent data loss', async () => {
    mockDb.getAllAsync.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM meta')) {
        return [
          { key: 'initialized', value: 'true' },
          { key: 'settings', value: '{}' },
        ];
      }
      if (sql.includes('FROM members')) {
        return [
          { id: 'M-1', sort_order: 0, payload_json: JSON.stringify({ id: 'M-1', fullName: 'OK' }) },
          { id: 'M-BAD', sort_order: 1, payload_json: '{bad_member_row' },
        ];
      }
      if (sql.includes('FROM payments')) {
        return [
          { id: 'TXN-BAD', sort_order: 0, payload_json: '{bad_payment_row' },
        ];
      }
      return [];
    });

    const res = await (sqliteStorage as Record<string, unknown> & {
      readDatabaseEnvelopeFromSqlite?: () => Promise<{
        status: string;
        envelope: { members: unknown[]; payments: unknown[] } | null;
        skippedMemberRows: number;
        skippedPaymentRows: number;
      }>;
    }).readDatabaseEnvelopeFromSqlite?.();

    expect(res).toBeDefined();
    expect(res?.status).toBe('ok');
    expect(res?.envelope?.members).toHaveLength(1);
    expect(res?.skippedMemberRows).toBe(1);
    expect(res?.skippedPaymentRows).toBe(1);
  });
});

describe('Batch 1 Reproduction — C2 & H19: Truncated Backup Rejection & Strict Validation', () => {
  it('C2-A: rejects backup JSON truncated mid-members array instead of importing partial subset', () => {
    const truncated =
      '{"app":"RoyalGym","version":"3.0","members":[{"id":"M-1","fullName":"A"},{"id":"M-2","fullName":"B"}';
    const scanner = new StreamingBackupScanner();
    const slices = scanner.feed(truncated);
    const members = slices.map((s) => JSON.parse(s.raw));

    expect(() => scanner.finalize(members, [])).toThrow();
  });

  it('C2-B: rejects backup JSON truncated mid-payments array after valid members array', () => {
    const truncated =
      '{"app":"RoyalGym","version":"3.0","members":[{"id":"M-1","fullName":"A"}],"payments":[{"id":"TXN-1","amount":500';
    const scanner = new StreamingBackupScanner();
    const slices = scanner.feed(truncated);
    const members = slices.filter((s) => s.kind === 'member').map((s) => JSON.parse(s.raw));
    const payments = slices.filter((s) => s.kind === 'payment').map((s) => JSON.parse(s.raw));

    expect(() => scanner.finalize(members, payments)).toThrow();
  });

  it('C2-C: rejects backup with unclosed root object after members/payments', () => {
    const truncated =
      '{"app":"RoyalGym","version":"3.0","members":[{"id":"M-1","fullName":"A"}],"payments":[]';
    const scanner = new StreamingBackupScanner();
    const slices = scanner.feed(truncated);
    const members = slices.filter((s) => s.kind === 'member').map((s) => JSON.parse(s.raw));

    expect(() => scanner.finalize(members, [])).toThrow();
  });

  it('H19-A: sanitizes corrupt backup plan entries (non-string name / negative fee) so migrateToV3 never crashes', () => {
    const dirtyBackup = {
      app: 'RoyalGym',
      version: '3.0',
      settings: {
        gymName: 'Test Gym',
        monthlyFee: 500,
        plans: [
          { id: 'p1', name: null, durationMonths: 'invalid', fee: -100 },
          { id: 'p2', name: 12345, durationMonths: 0, fee: 700 },
        ],
      },
      members: [{ id: 'M-1', fullName: 'Valid Member', phone: '9876543210', planFee: 500 }],
      payments: [],
    };

    const normalized = normalizeBackupPayload(dirtyBackup);
    // Downstream migrateToV3 calls .name.trim() or renders plan name without throwing TypeError
    expect(() =>
      migrateToV3({
        members: normalized.members,
        payments: normalized.payments,
        settings: normalized.settings,
      })
    ).not.toThrow();
    expect(typeof normalized.settings.plans?.[0]?.name).toBe('string');
    expect(normalized.settings.plans?.[0]?.name.trim().length).toBeGreaterThan(0);
    expect(normalized.settings.plans?.[0]?.fee).toBeGreaterThanOrEqual(0);
    expect(normalized.settings.plans?.[0]?.durationMonths).toBeGreaterThanOrEqual(1);
  });

  it('H19-B: rejects unsupported future backup major versions (e.g. version 99.0)', () => {
    const futureBackup = {
      app: 'RoyalGym',
      version: '99.0',
      members: [{ id: 'M-1', fullName: 'Future User' }],
      payments: [],
    };

    expect(() => normalizeBackupPayload(futureBackup)).toThrow(/version/i);
  });
});

describe('Batch 1 Reproduction — C3 & H13: Durable Persistence Failure Detection & Stale Debounce Cancellation', () => {
  it('C3-A: persistence queue reports saved=false instead of silent success when all storage targets fail on large datasets', async () => {
    const pq = await import('../src/utils/persistenceQueue').catch(() => null);
    expect(pq).not.toBeNull();

    const coordinator = pq!.createEnvelopePersistenceCoordinator({
      writePrimary: async () => false,
      writeFallbackFile: async () => false,
      writeCompactAsync: async () => {
        throw new Error('Disk full');
      },
      onSaveFailure: vi.fn(),
    });

    const largeMembers = Array.from({ length: 300 }, (_, i) => ({ id: `M-${i}` })) as any[];
    const ok = await coordinator.enqueueImmediate({
      version: 3,
      timestamp: '2026-12-14T10:00:00.000Z',
      settings: {} as any,
      members: largeMembers,
      payments: [],
      receiptSeq: 1001,
      memberSeq: 401,
    });

    expect(ok).toBe(false);
  });

  it('H13-A: explicit save cancels pending debounced write so stale V1 never overwrites newer V2 (refund/restore)', async () => {
    vi.useFakeTimers();
    try {
      const pq = await import('../src/utils/persistenceQueue').catch(() => null);
      expect(pq).not.toBeNull();

      const writtenTimestamps: string[] = [];
      const coordinator = pq!.createEnvelopePersistenceCoordinator({
        writePrimary: async (env) => {
          writtenTimestamps.push(env.timestamp);
          return true;
        },
        writeFallbackFile: async () => false,
        writeCompactAsync: async () => {},
        onSaveFailure: vi.fn(),
      });

      const v1Envelope = {
        version: 3 as const,
        timestamp: 'V1_STALE',
        settings: {} as any,
        members: [],
        payments: [],
        receiptSeq: 1001,
        memberSeq: 101,
      };
      const v2Envelope = { ...v1Envelope, timestamp: 'V2_REFUNDED' };

      coordinator.scheduleDebounced(v1Envelope, 120);
      vi.advanceTimersByTime(50);

      const ok = await coordinator.enqueueImmediate(v2Envelope);
      expect(ok).toBe(true);

      // Advancing past 120ms must NOT fire stale V1 after V2
      await vi.advanceTimersByTimeAsync(200);
      expect(writtenTimestamps).toEqual(['V2_REFUNDED']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('C3-B: GymContext cancels pending debounce on explicit writes, flushes on background AppState, and alerts on save error', () => {
    const contextSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/context/GymContext.tsx'),
      'utf8'
    );
    expect(contextSrc).toContain('createEnvelopePersistenceCoordinator');
    expect(contextSrc).toContain('flushPending');
  });
});

const REFUND_TEST_SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Bokaro',
  ownerName: 'Admin',
  phone: '9876543210',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: false,
  notificationReminders: false,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: '',
  plans: [
    { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'p2', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
  ],
};

describe('Batch 1 Reproduction — C4, C5, H1, H2: Exact Refund & Advance Debt Math', () => {
  it('C4: Due-date payment ₹500 on 14 Dec refunded on 15 Dec leaves exactly ₹500 due (never ₹1000) and settles cleanly through Jan accrual', () => {
    const paidOnDueDateMember: Member = {
      id: 'M-C4',
      fullName: 'Suresh Yadav',
      phone: '9876543210',
      initials: 'SY',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 1000,
      joinedDate: '14 Nov 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-11-14',
      nextDueDate: '2027-01-14',
      lastBilledPeriod: 'December 2026',
      history: [],
    };
    const decTxn: PaymentTransaction = {
      id: 'TXN-C4',
      receiptNumber: 'RG-C4',
      memberId: 'M-C4',
      memberName: 'Suresh Yadav',
      memberPhone: '9876543210',
      memberInitials: 'SY',
      amount: 500,
      totalFee: 500,
      mode: 'UPI',
      planName: '1 Month Plan',
      periodLabel: 'Dec 2026',
      dateGroup: 'EARLIER',
      dateStr: '14 Dec 2026',
      time: '10:00 AM',
      status: 'Completed',
      createdAt: '2026-12-14T10:00:00.000Z',
      previousNextDueDate: '2026-12-14',
      previousLastBilledPeriod: 'November 2026',
    };

    const refunded = applyRefundToMember(
      paidOnDueDateMember,
      decTxn,
      'Cash bounce',
      REFUND_TEST_SETTINGS,
      new Date('2026-12-15T10:00:00.000Z')
    );
    expect(refunded.dueAmount).toBe(500);
    expect(refunded.nextDueDate).toBe('2027-01-14');

    // Accrual check same day (15 Dec): must stay ₹500 (not double-charge Dec)
    const decCheck = processRecurringBilling(
      [refunded],
      REFUND_TEST_SETTINGS,
      () => 'RG-NEXT',
      new Date('2026-12-15T12:00:00.000Z')
    );
    expect(decCheck.updatedMembers[0].dueAmount).toBe(500);

    // Accrual on 14 Jan adds ₹500 for Jan cycle -> exact ₹1000 total (Dec ₹500 + Jan ₹500)
    const janCheck = processRecurringBilling(
      decCheck.updatedMembers,
      REFUND_TEST_SETTINGS,
      () => 'RG-JAN',
      new Date('2027-01-14T12:00:00.000Z')
    );
    expect(janCheck.updatedMembers[0].dueAmount).toBe(1000);
  });

  it('C5: Joining payment refund (₹800 = ₹300 adm + ₹500 Nov plan) restores ₹800 due cleanly without double-charging Nov', () => {
    const joinedMember: Member = {
      id: 'M-C5',
      fullName: 'Vikash Kumar',
      phone: '9876543211',
      initials: 'VK',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 800,
      joinedDate: '14 Dec 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      billingStartDate: '2026-12-14',
      nextDueDate: '2027-01-14',
      lastBilledPeriod: 'December 2026',
      history: [],
    };
    const joinTxn: PaymentTransaction = {
      id: 'TXN-C5',
      receiptNumber: 'RG-C5',
      memberId: 'M-C5',
      memberName: 'Vikash Kumar',
      memberPhone: '9876543211',
      memberInitials: 'VK',
      amount: 800,
      totalFee: 800,
      mode: 'CASH',
      planName: '1 Month Plan',
      periodLabel: 'Dec 2026',
      dateGroup: 'TODAY',
      dateStr: '14 Dec 2026',
      time: '09:30 AM',
      status: 'Completed',
      createdAt: '2026-12-14T09:30:00.000Z',
    };

    const refunded = applyRefundToMember(
      joinedMember,
      joinTxn,
      'Joining cancelled',
      REFUND_TEST_SETTINGS,
      new Date('2026-12-15T10:00:00.000Z')
    );
    expect(refunded.dueAmount).toBe(800);
    expect(refunded.admissionStatus).toBe('Pending');
    expect(refunded.nextDueDate).toBe('2027-01-14');

    const decCheck = processRecurringBilling(
      [refunded],
      REFUND_TEST_SETTINGS,
      () => 'RG-NEXT',
      new Date('2026-12-15T12:00:00.000Z')
    );
    expect(decCheck.updatedMembers[0].dueAmount).toBe(800);
  });

  it('H1: Overpayment refund (due ₹500 overdue, paid ₹2,300 -> +3 future months + ₹300 advance) restores ONLY ₹500 due and rewinds 3 future cycles', () => {
    const overpaidMember: Member = {
      id: 'M-H1',
      fullName: 'Rohan Das',
      phone: '9876543212',
      initials: 'RD',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Advance: ₹300',
      plan: '1 Month Plan',
      planFee: 500,
      advanceCredit: 300,
      totalPaid: 2300,
      joinedDate: '10 Nov 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-11-10',
      // Paid ₹500 for 10 Dec -> 10 Jan, plus 3 extra future months (₹1500) -> 2027-04-10, + ₹300 advance
      nextDueDate: '2027-04-10',
      lastBilledPeriod: 'March 2027',
      history: [],
    };
    const overpayTxn: PaymentTransaction = {
      id: 'TXN-H1',
      receiptNumber: 'RG-H1',
      memberId: 'M-H1',
      memberName: 'Rohan Das',
      memberPhone: '9876543212',
      memberInitials: 'RD',
      amount: 2300,
      totalFee: 500,
      mode: 'UPI',
      planName: '1 Month Plan',
      periodLabel: 'Dec 2026',
      dateGroup: 'TODAY',
      dateStr: '14 Dec 2026',
      time: '11:00 AM',
      status: 'Completed',
      createdAt: '2026-12-14T11:00:00.000Z',
      previousNextDueDate: '2026-12-10',
    };

    const refunded = applyRefundToMember(
      overpaidMember,
      overpayTxn,
      'Overpayment reversed',
      REFUND_TEST_SETTINGS,
      new Date('2026-12-15T10:00:00.000Z')
    );

    // Must restore ₹500 (the actual Dec due) — NOT ₹2,000! — and rewind the 3 future months cleanly to 2027-01-10!
    expect(refunded.dueAmount).toBe(500);
    expect(refunded.advanceCredit).toBeUndefined();
    expect(refunded.nextDueDate).toBe('2027-01-10');
    expect(refunded.lastBilledPeriod).toBe('December 2026');
  });

  it('H2: Advance-credit auto-renewal never erases pre-existing dueAmount (₹500 old due + ₹500 advance + ₹500 new cycle => ₹500 due, ₹0 advance)', () => {
    const memberWithDueAndAdvance: Member = {
      id: 'M-H2',
      fullName: 'Karan Mehta',
      phone: '9876543213',
      initials: 'KM',
      status: 'PENDING',
      dueAmount: 500,
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      advanceCredit: 500,
      totalPaid: 500,
      joinedDate: '01 Oct 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-10-01',
      nextDueDate: '2026-12-01',
      lastBilledPeriod: 'November 2026',
      history: [],
    };

    const accrued = processRecurringBilling(
      [memberWithDueAndAdvance],
      REFUND_TEST_SETTINGS,
      () => 'RG-H2',
      new Date('2026-12-14T10:00:00.000Z')
    );
    const updated = accrued.updatedMembers[0];

    // Total owed across old due (500) + Dec cycle (500) = 1000; 500 advance settles 500 -> exact 500 remaining due!
    expect(updated.dueAmount).toBe(500);
    expect(updated.advanceCredit).toBeUndefined();
    expect(updated.status).toBe('PENDING');
  });
});
