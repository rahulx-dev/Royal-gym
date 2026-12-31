import { expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readDatabaseEnvelopeFromSqlite, writeDatabaseEnvelopeToSqlite, resetSqliteTrackingForTests } from '../src/utils/sqliteStorage';
import { calculateFinancialStats } from '../src/utils/stats';
import { parseBackupJsonSafely } from '../src/utils/backup';
import { migrateToV3 } from '../src/utils/migrations';
import type { DatabaseEnvelope, Member, PaymentTransaction, GymSettings } from '../src/types';

// Execute the production statements against real SQLite. The adapter substitutes
// only Expo's async bridge. The database is private to this test process.
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => bridge }));
const db = new DatabaseSync(':memory:');
const bridge = {
  execAsync: async (sql: string) => db.exec(sql),
  prepareAsync: async (sql: string) => {
    const statement = db.prepare(sql);
    return {
      executeAsync: async (values: (number|string)[]) => statement.run(...values),
      finalizeAsync: async () => {},
    };
  },
  getAllAsync: async (sql: string) => db.prepare(sql).all(),
  getFirstAsync: async (sql: string) => db.prepare(sql).get(),
  async withExclusiveTransactionAsync(work: (tx: typeof bridge) => Promise<void>) {
    db.exec('BEGIN EXCLUSIVE');
    try {
      await work(bridge);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};

it('round-trips a large synthetic ledger and rolls back interrupted payments and replacement', async () => {
  const settings = { gymName: 'QA', plans: [{ id: 'm', name: 'Monthly', fee: 500, durationMonths: 1 }],
    admissionFee: 0, monthlyFee: 500, quarterlyFee: 1400, absentMonthPolicy: true, notificationReminders: false,
    dueDatePolicy: 'Same day as joining date', dailySummaryTime: '08:00 AM', location: 'QA', phone: '',
    ownerName: '', whatsAppTemplate: 'Hello {name}, {gym} {amount}' } as GymSettings;
  const members = Array.from({ length: 500 }, (_, i) => ({
    id: 'M-' + (101+i), fullName: 'Member ' + i, phone: '', initials: 'M', history: [],
    joinedDate: '01 Jan 2024', plan: 'Monthly', planFee: 500, totalPaid: 10000,
    nextDueDate: '2030-01-01', admissionFee: 0, admissionStatus: 'Paid', status: 'PAID', dueAmount: 0,
  } as Member));
  const payments = Array.from({ length: 10000 }, (_, i) => ({
    id: 'T-' + i, receiptNumber: 'QA-2025-' + (1001+i), memberId: members[i%500].id,
    memberName: members[i%500].fullName, amount: 500, mode: i%2 ? 'UPI' : 'CASH',
    status: 'Completed', createdAt: '2025-08-03T09:00:00Z',
  } as PaymentTransaction));
  const seed = migrateToV3({ members, payments, settings });
  const data: DatabaseEnvelope = { members: seed.members, payments: seed.payments, version: 3, settings,
    receiptSeq: 11001, memberSeq: 601, timestamp: '2026-01-01T00:00:00Z' };
  expect(await writeDatabaseEnvelopeToSqlite(data,true)).toBe(true);
  const read = async () => {
    resetSqliteTrackingForTests();
    const result = await readDatabaseEnvelopeFromSqlite();
    expect(result.status).toBe('ok');
    return result.envelope!;
  };
  const loaded = await read();
  expect(JSON.stringify(loaded.members)).toBe(JSON.stringify(data.members));
  expect(JSON.stringify(loaded.payments)).toBe(JSON.stringify(data.payments));
  const text = JSON.stringify({ ...loaded, app: 'RoyalGym', version: '3.0' });
  const restored = parseBackupJsonSafely(text);
  const { members: rows, payments: entries } = restored;
  const next = { ...loaded, members: [{ ...rows[0], totalPaid: 10500 }, ...rows.slice(1)],
    payments: [{ ...entries[0], id: 'T-new', receiptNumber: 'QA-2026-11001' }, ...entries], receiptSeq: 11002 };
  db.exec("CREATE TRIGGER fail_insert BEFORE INSERT ON payments BEGIN SELECT RAISE(ABORT, 'simulated failure'); END");
  expect(await writeDatabaseEnvelopeToSqlite(next)).toBe(false);
  expect(await writeDatabaseEnvelopeToSqlite(next,true)).toBe(false);
  db.exec('DROP TRIGGER fail_insert');
  const recovered = await read();
  expect(recovered.receiptSeq).toBe(11001);
  expect(JSON.stringify(recovered.members)).toBe(JSON.stringify(rows));
  expect(JSON.stringify(recovered.payments)).toBe(JSON.stringify(entries));
  expect(await writeDatabaseEnvelopeToSqlite({ ...loaded, members: [], payments: [] },true)).toBe(true);
  expect((await read()).members).toHaveLength(0);
  expect(await writeDatabaseEnvelopeToSqlite({ ...loaded, ...restored, version: 3 },true)).toBe(true);
  const roundTrip = await read();
  expect(JSON.stringify(roundTrip.members)).toBe(JSON.stringify(rows));
  expect(JSON.stringify(roundTrip.payments)).toBe(JSON.stringify(entries));
  expect(roundTrip.settings.gymName).toEqual(settings.gymName);
  const searchStart = performance.now();
  const matches = roundTrip.members.filter(m => m.fullName.toLowerCase().includes('member 42'));
  const statsStart = performance.now();
  const stats = calculateFinancialStats(roundTrip.members, roundTrip.payments);
  const saveStart = performance.now();
  expect(await writeDatabaseEnvelopeToSqlite({ ...next, members: [next.members[0], ...roundTrip.members.slice(1)],
    payments: [next.payments[0], ...roundTrip.payments] })).toBe(true);
  const end = performance.now();
  expect(matches).toHaveLength(11);
  expect(stats.totalCollected).toBe(5000000);
  expect((await read()).payments).toHaveLength(10001);
  console.log('SQLITE_QA', JSON.stringify({ search: statsStart-searchStart, dashboard: saveStart-statsStart, save: end-saveStart }));
  db.close();
}, 30000);
