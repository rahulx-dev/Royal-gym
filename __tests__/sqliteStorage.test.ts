import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(),
}));

import { computeOrderedDelta } from '../src/utils/sqliteStorage';

describe('SQLite Incremental Ordered Delta Sync', () => {
  it('prepends new items with O(1) insert without touching existing rows', () => {
    const m1 = { id: 'M-1', name: 'A' };
    const m2 = { id: 'M-2', name: 'B' };
    const prevMap = new Map([
      ['M-1', { ref: m1, sortOrder: 0 }],
      ['M-2', { ref: m2, sortOrder: 1 }],
    ]);

    const m3 = { id: 'M-3', name: 'C' };
    const delta = computeOrderedDelta([m3, m1, m2], prevMap, 0, 1);

    expect(delta.needsFullReplace).toBe(false);
    expect(delta.deletes).toEqual([]);
    expect(delta.upserts).toEqual([{ id: 'M-3', sortOrder: -1, item: m3 }]);
    expect(delta.nextMinSort).toBe(-1);
    expect(delta.nextMaxSort).toBe(1);
  });

  it('updates only the single mutated object reference and deletes removed ids', () => {
    const m1 = { id: 'M-1', due: 500 };
    const m2 = { id: 'M-2', due: 0 };
    const m3 = { id: 'M-3', due: 100 };
    const prevMap = new Map([
      ['M-1', { ref: m1, sortOrder: 0 }],
      ['M-2', { ref: m2, sortOrder: 1 }],
      ['M-3', { ref: m3, sortOrder: 2 }],
    ]);

    const m1Paid = { id: 'M-1', due: 0 };
    const delta = computeOrderedDelta([m1Paid, m3], prevMap, 0, 2);

    expect(delta.needsFullReplace).toBe(false);
    expect(delta.upserts).toEqual([{ id: 'M-1', sortOrder: 0, item: m1Paid }]);
    expect(delta.deletes).toEqual(['M-2']);
  });

  it('inserts restored items mid-list using valid fractional sort_order', () => {
    const m1 = { id: 'M-1' };
    const m3 = { id: 'M-3' };
    const prevMap = new Map([
      ['M-1', { ref: m1, sortOrder: 0 }],
      ['M-3', { ref: m3, sortOrder: 1 }],
    ]);

    const m2 = { id: 'M-2' };
    const delta = computeOrderedDelta([m1, m2, m3], prevMap, 0, 1);

    expect(delta.needsFullReplace).toBe(false);
    expect(delta.upserts).toEqual([{ id: 'M-2', sortOrder: 0.5, item: m2 }]);
  });

  it('falls back cleanly to full replace if items are reordered', () => {
    const m1 = { id: 'M-1' };
    const m2 = { id: 'M-2' };
    const prevMap = new Map([
      ['M-1', { ref: m1, sortOrder: 0 }],
      ['M-2', { ref: m2, sortOrder: 1 }],
    ]);

    const delta = computeOrderedDelta([m2, m1], prevMap, 0, 1);
    expect(delta.needsFullReplace).toBe(true);
    expect(delta.upserts.map((u) => [u.id, u.sortOrder])).toEqual([
      ['M-2', 0],
      ['M-1', 1],
    ]);
  });
});
