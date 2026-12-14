import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { DatabaseEnvelope, GymSettings, Member, PaymentTransaction } from '../types';

const SQLITE_DB_NAME = 'royal_gym_v3.db';

interface OrderedRowEntry<T> {
  ref: T;
  sortOrder: number;
}

interface SqliteTrackingSnapshot {
  hasSyncedOnce: boolean;
  members: Map<string, OrderedRowEntry<Member>>;
  payments: Map<string, OrderedRowEntry<PaymentTransaction>>;
  minMemberSort: number;
  maxMemberSort: number;
  minPaymentSort: number;
  maxPaymentSort: number;
  lastSettingsJson: string;
  lastReceiptSeq: number;
  lastMemberSeq: number;
}

const createEmptySnapshot = (): SqliteTrackingSnapshot => ({
  hasSyncedOnce: false,
  members: new Map(),
  payments: new Map(),
  minMemberSort: 0,
  maxMemberSort: -1,
  minPaymentSort: 0,
  maxPaymentSort: -1,
  lastSettingsJson: '',
  lastReceiptSeq: -1,
  lastMemberSeq: -1,
});

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let trackingSnapshot: SqliteTrackingSnapshot = createEmptySnapshot();

async function getSqliteDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = (async () => {
    const db = await SQLite.openDatabaseAsync(SQLITE_DB_NAME);
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA temp_store = MEMORY;
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY NOT NULL,
        sort_order REAL NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_members_order ON members(sort_order);
      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY NOT NULL,
        sort_order REAL NOT NULL,
        member_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(sort_order);
      CREATE INDEX IF NOT EXISTS idx_payments_member ON payments(member_id);
    `);
    return db;
  })().catch((err) => {
    dbPromise = null;
    throw err;
  });

  return dbPromise;
}

export function resetSqliteTrackingForTests(): void {
  trackingSnapshot = createEmptySnapshot();
  dbPromise = null;
}

/**
 * Computes minimal row upserts & deletions by comparing incoming ordered items
 * against the last synced reference map. Prepends (`[newItem, ...prev]`) cost
 * O(1) SQLite writes without shifting existing rows' sort_order.
 */
export function computeOrderedDelta<T extends { id: string }>(
  items: T[],
  prevMap: Map<string, OrderedRowEntry<T>>,
  prevMinSort: number,
  prevMaxSort: number
): {
  needsFullReplace: boolean;
  upserts: { id: string; sortOrder: number; item: T }[];
  deletes: string[];
  nextMap: Map<string, OrderedRowEntry<T>>;
  nextMinSort: number;
  nextMaxSort: number;
} {
  const nextMap = new Map<string, OrderedRowEntry<T>>();
  const upserts: { id: string; sortOrder: number; item: T }[] = [];
  const nextIds = new Set<string>();
  let minSort = prevMinSort;
  let maxSort = prevMaxSort;
  let needsFullReplace = false;

  // Assign sortOrder cleanly for new/existing items
  const assignedOrders = new Array<number>(items.length);

  // First pass: capture existing items' sort orders & detect arbitrary reordering
  let lastExistingOrder = -Infinity;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    nextIds.add(item.id);
    const existing = prevMap.get(item.id);
    if (existing) {
      if (existing.sortOrder <= lastExistingOrder) {
        needsFullReplace = true;
        break;
      }
      lastExistingOrder = existing.sortOrder;
      assignedOrders[i] = existing.sortOrder;
    } else {
      assignedOrders[i] = Number.NaN;
    }
  }

  if (needsFullReplace) {
    const fullMap = new Map<string, OrderedRowEntry<T>>();
    for (let i = 0; i < items.length; i++) {
      fullMap.set(items[i].id, { ref: items[i], sortOrder: i });
    }
    return {
      needsFullReplace: true,
      upserts: items.map((item, idx) => ({ id: item.id, sortOrder: idx, item })),
      deletes: [],
      nextMap: fullMap,
      nextMinSort: 0,
      nextMaxSort: items.length - 1,
    };
  }

  // Second pass: assign fractional/boundary sortOrders for newly inserted items
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let sortOrder = assignedOrders[i];

    if (Number.isNaN(sortOrder)) {
      // Find next valid assigned sortOrder after i
      let nextAssigned = Number.NaN;
      for (let j = i + 1; j < items.length; j++) {
        if (!Number.isNaN(assignedOrders[j])) {
          nextAssigned = assignedOrders[j];
          break;
        }
      }
      const prevAssigned = i > 0 ? assignedOrders[i - 1] : Number.NaN;

      if (Number.isNaN(prevAssigned) && Number.isNaN(nextAssigned)) {
        sortOrder = ++maxSort;
      } else if (Number.isNaN(prevAssigned)) {
        // Inserted at head
        minSort = Math.min(minSort, nextAssigned) - 1;
        sortOrder = minSort;
      } else if (Number.isNaN(nextAssigned)) {
        // Appended at tail
        maxSort = Math.max(maxSort, prevAssigned) + 1;
        sortOrder = maxSort;
      } else {
        const mid = (prevAssigned + nextAssigned) / 2;
        if (!(mid > prevAssigned && mid < nextAssigned)) {
          // Precision exhausted after repeated middle insertions -> clean reindex
          const fullMap = new Map<string, OrderedRowEntry<T>>();
          for (let k = 0; k < items.length; k++) {
            fullMap.set(items[k].id, { ref: items[k], sortOrder: k });
          }
          return {
            needsFullReplace: true,
            upserts: items.map((x, idx) => ({ id: x.id, sortOrder: idx, item: x })),
            deletes: [],
            nextMap: fullMap,
            nextMinSort: 0,
            nextMaxSort: items.length - 1,
          };
        }
        sortOrder = mid;
      }
      assignedOrders[i] = sortOrder;
      upserts.push({ id: item.id, sortOrder, item });
    } else {
      const existing = prevMap.get(item.id)!;
      if (existing.ref !== item) {
        upserts.push({ id: item.id, sortOrder, item });
      }
    }

    if (sortOrder < minSort || nextMap.size === 0) minSort = sortOrder;
    if (sortOrder > maxSort || nextMap.size === 0) maxSort = sortOrder;
    nextMap.set(item.id, { ref: item, sortOrder });
  }

  const deletes: string[] = [];
  for (const prevId of prevMap.keys()) {
    if (!nextIds.has(prevId)) {
      deletes.push(prevId);
    }
  }

  return {
    needsFullReplace: false,
    upserts,
    deletes,
    nextMap,
    nextMinSort: nextMap.size === 0 ? 0 : minSort,
    nextMaxSort: nextMap.size === 0 ? -1 : maxSort,
  };
}

export type SqliteReadStatus = 'ok' | 'uninitialized' | 'error';

export interface SqliteReadResult {
  status: SqliteReadStatus;
  envelope: DatabaseEnvelope | null;
  skippedMemberRows: number;
  skippedPaymentRows: number;
  settingsCorrupt?: boolean;
  corruptSettingsRaw?: string;
  errorMessage?: string;
}

/**
 * Loads the persisted Royal Gym database from native SQLite on Android/iOS,
 * distinguishing cleanly between an uninitialized DB ('uninitialized'),
 * a readable DB ('ok'), and a transient/storage error ('error') so callers
 * never overwrite real SQLite data with empty/stale fallbacks on failure.
 */
export async function readDatabaseEnvelopeFromSqlite(): Promise<SqliteReadResult> {
  if (Platform.OS === 'web') {
    return {
      status: 'uninitialized',
      envelope: null,
      skippedMemberRows: 0,
      skippedPaymentRows: 0,
    };
  }
  try {
    const db = await getSqliteDb();
    const metaRows = await db.getAllAsync<{ key: string; value: string }>(
      'SELECT key, value FROM meta'
    );

    const metaMap = new Map<string, string>();
    if (metaRows && metaRows.length > 0) {
      for (const row of metaRows) {
        metaMap.set(row.key, row.value);
      }
    }

    const isInitializedFlag = metaMap.get('initialized') === 'true';
    if (!isInitializedFlag) {
      const mCountRow = await db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) as cnt FROM members'
      );
      const pCountRow = await db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) as cnt FROM payments'
      );
      const hasAnyData = (mCountRow?.cnt ?? 0) > 0 || (pCountRow?.cnt ?? 0) > 0;
      if (!hasAnyData) {
        return {
          status: 'uninitialized',
          envelope: null,
          skippedMemberRows: 0,
          skippedPaymentRows: 0,
        };
      }
    }

    const rawSettingsVal = metaMap.get('settings');
    const settingsJson = rawSettingsVal || '{}';
    let settings = {} as GymSettings;
    let settingsCorrupt = false;
    let corruptSettingsRaw: string | undefined;
    try {
      const parsedSettings = JSON.parse(settingsJson);
      if (parsedSettings && typeof parsedSettings === 'object' && !Array.isArray(parsedSettings)) {
        settings = parsedSettings as GymSettings;
      } else {
        settingsCorrupt = Boolean(rawSettingsVal);
      }
    } catch {
      settingsCorrupt = Boolean(rawSettingsVal);
    }

    if (settingsCorrupt && rawSettingsVal) {
      corruptSettingsRaw = rawSettingsVal;
      if (typeof db.runAsync === 'function') {
        try {
          await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [
            'settings_corrupt_backup',
            rawSettingsVal,
          ]);
        } catch {
          // Best-effort backup; do not fail recovery read if meta write fails
        }
      }
    }

    const receiptSeq = Number(metaMap.get('receiptSeq') || 1001) || 1001;
    const memberSeq = Number(metaMap.get('memberSeq') || 101) || 101;
    const timestamp = metaMap.get('timestamp') || new Date().toISOString();

    const memberRows = await db.getAllAsync<{
      id: string;
      sort_order: number;
      payload_json: string;
    }>('SELECT id, sort_order, payload_json FROM members ORDER BY sort_order ASC');

    const paymentRows = await db.getAllAsync<{
      id: string;
      sort_order: number;
      payload_json: string;
    }>('SELECT id, sort_order, payload_json FROM payments ORDER BY sort_order ASC');

    const members: Member[] = [];
    const membersMap = new Map<string, OrderedRowEntry<Member>>();
    let minM = 0;
    let maxM = -1;
    let skippedMemberRows = 0;

    for (let i = 0; i < memberRows.length; i++) {
      const r = memberRows[i];
      try {
        const parsed = JSON.parse(r.payload_json) as Member;
        if (parsed && typeof parsed === 'object') {
          members.push(parsed);
          membersMap.set(parsed.id || r.id, { ref: parsed, sortOrder: r.sort_order });
          if (members.length === 1 || r.sort_order < minM) minM = r.sort_order;
          if (members.length === 1 || r.sort_order > maxM) maxM = r.sort_order;
        } else {
          skippedMemberRows++;
        }
      } catch {
        skippedMemberRows++;
      }
    }

    const payments: PaymentTransaction[] = [];
    const paymentsMap = new Map<string, OrderedRowEntry<PaymentTransaction>>();
    let minP = 0;
    let maxP = -1;
    let skippedPaymentRows = 0;

    for (let i = 0; i < paymentRows.length; i++) {
      const r = paymentRows[i];
      try {
        const parsed = JSON.parse(r.payload_json) as PaymentTransaction;
        if (parsed && typeof parsed === 'object') {
          payments.push(parsed);
          paymentsMap.set(parsed.id || r.id, { ref: parsed, sortOrder: r.sort_order });
          if (payments.length === 1 || r.sort_order < minP) minP = r.sort_order;
          if (payments.length === 1 || r.sort_order > maxP) maxP = r.sort_order;
        } else {
          skippedPaymentRows++;
        }
      } catch {
        skippedPaymentRows++;
      }
    }

    trackingSnapshot = {
      hasSyncedOnce: true,
      members: membersMap,
      payments: paymentsMap,
      minMemberSort: members.length === 0 ? 0 : minM,
      maxMemberSort: maxM,
      minPaymentSort: payments.length === 0 ? 0 : minP,
      maxPaymentSort: maxP,
      lastSettingsJson: settingsCorrupt ? '' : settingsJson,
      lastReceiptSeq: receiptSeq,
      lastMemberSeq: memberSeq,
    };

    return {
      status: 'ok',
      envelope: {
        version: 3,
        timestamp,
        settings,
        members,
        payments,
        receiptSeq,
        memberSeq,
      },
      skippedMemberRows,
      skippedPaymentRows,
      settingsCorrupt,
      ...(corruptSettingsRaw ? { corruptSettingsRaw } : {}),
    };
  } catch (err) {
    console.warn('SQLite read failed:', err);
    return {
      status: 'error',
      envelope: null,
      skippedMemberRows: 0,
      skippedPaymentRows: 0,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Backward-compatible wrapper returning null when uninitialized or failed.
 */
export async function readDatabaseEnvelopeFromSqliteSafe(): Promise<DatabaseEnvelope | null> {
  const res = await readDatabaseEnvelopeFromSqlite();
  return res.status === 'ok' ? res.envelope : null;
}

/**
 * Persists DatabaseEnvelope to SQLite using incremental row-level diffs
 * (O(changed rows) in <2ms on normal edits; full atomic batch on restore/migration).
 */
export async function writeDatabaseEnvelopeToSqlite(
  envelope: DatabaseEnvelope,
  forceReplace = false
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const db = await getSqliteDb();
    const shouldFullReplace = forceReplace || !trackingSnapshot.hasSyncedOnce;
    const settingsJson = JSON.stringify(envelope.settings);
    const nextReceiptSeq = Number(envelope.receiptSeq) || 1001;
    const nextMemberSeq = Number(envelope.memberSeq) || 101;
    const nextTimestamp = envelope.timestamp || new Date().toISOString();

    const memberDelta = shouldFullReplace
      ? {
          needsFullReplace: true,
          upserts: envelope.members.map((item, idx) => ({ id: item.id, sortOrder: idx, item })),
          deletes: [] as string[],
          nextMap: new Map(
            envelope.members.map((item, idx) => [item.id, { ref: item, sortOrder: idx }])
          ),
          nextMinSort: 0,
          nextMaxSort: envelope.members.length - 1,
        }
      : computeOrderedDelta(
          envelope.members,
          trackingSnapshot.members,
          trackingSnapshot.minMemberSort,
          trackingSnapshot.maxMemberSort
        );

    const paymentDelta = shouldFullReplace
      ? {
          needsFullReplace: true,
          upserts: envelope.payments.map((item, idx) => ({ id: item.id, sortOrder: idx, item })),
          deletes: [] as string[],
          nextMap: new Map(
            envelope.payments.map((item, idx) => [item.id, { ref: item, sortOrder: idx }])
          ),
          nextMinSort: 0,
          nextMaxSort: envelope.payments.length - 1,
        }
      : computeOrderedDelta(
          envelope.payments,
          trackingSnapshot.payments,
          trackingSnapshot.minPaymentSort,
          trackingSnapshot.maxPaymentSort
        );

    await db.withExclusiveTransactionAsync(async (txn) => {
      // 1. Sync members table
      if (memberDelta.needsFullReplace) {
        await txn.execAsync('DELETE FROM members;');
      } else if (memberDelta.deletes.length > 0) {
        const delStmt = await txn.prepareAsync('DELETE FROM members WHERE id = ?');
        try {
          for (const id of memberDelta.deletes) {
            await delStmt.executeAsync([id]);
          }
        } finally {
          await delStmt.finalizeAsync();
        }
      }

      if (memberDelta.upserts.length > 0) {
        const upsertMemberStmt = await txn.prepareAsync(
          'INSERT OR REPLACE INTO members (id, sort_order, payload_json) VALUES (?, ?, ?)'
        );
        try {
          for (const entry of memberDelta.upserts) {
            await upsertMemberStmt.executeAsync([
              entry.id,
              entry.sortOrder,
              JSON.stringify(entry.item),
            ]);
          }
        } finally {
          await upsertMemberStmt.finalizeAsync();
        }
      }

      // 2. Sync payments table
      if (paymentDelta.needsFullReplace) {
        await txn.execAsync('DELETE FROM payments;');
      } else if (paymentDelta.deletes.length > 0) {
        const delPayStmt = await txn.prepareAsync('DELETE FROM payments WHERE id = ?');
        try {
          for (const id of paymentDelta.deletes) {
            await delPayStmt.executeAsync([id]);
          }
        } finally {
          await delPayStmt.finalizeAsync();
        }
      }

      if (paymentDelta.upserts.length > 0) {
        const upsertPayStmt = await txn.prepareAsync(
          'INSERT OR REPLACE INTO payments (id, sort_order, member_id, payload_json) VALUES (?, ?, ?, ?)'
        );
        try {
          for (const entry of paymentDelta.upserts) {
            await upsertPayStmt.executeAsync([
              entry.id,
              entry.sortOrder,
              entry.item.memberId || '',
              JSON.stringify(entry.item),
            ]);
          }
        } finally {
          await upsertPayStmt.finalizeAsync();
        }
      }

      // 3. Sync metadata
      const metaStmt = await txn.prepareAsync(
        'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)'
      );
      try {
        await metaStmt.executeAsync(['initialized', 'true']);
        await metaStmt.executeAsync(['version', '3']);
        await metaStmt.executeAsync(['timestamp', nextTimestamp]);
        if (shouldFullReplace || settingsJson !== trackingSnapshot.lastSettingsJson) {
          await metaStmt.executeAsync(['settings', settingsJson]);
        }
        if (shouldFullReplace || nextReceiptSeq !== trackingSnapshot.lastReceiptSeq) {
          await metaStmt.executeAsync(['receiptSeq', String(nextReceiptSeq)]);
        }
        if (shouldFullReplace || nextMemberSeq !== trackingSnapshot.lastMemberSeq) {
          await metaStmt.executeAsync(['memberSeq', String(nextMemberSeq)]);
        }
      } finally {
        await metaStmt.finalizeAsync();
      }
    });

    trackingSnapshot = {
      hasSyncedOnce: true,
      members: memberDelta.nextMap,
      payments: paymentDelta.nextMap,
      minMemberSort: memberDelta.nextMinSort,
      maxMemberSort: memberDelta.nextMaxSort,
      minPaymentSort: paymentDelta.nextMinSort,
      maxPaymentSort: paymentDelta.nextMaxSort,
      lastSettingsJson: settingsJson,
      lastReceiptSeq: nextReceiptSeq,
      lastMemberSeq: nextMemberSeq,
    };

    return true;
  } catch (err) {
    console.warn('SQLite write failed:', err);
    return false;
  }
}
