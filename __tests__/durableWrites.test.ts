import { beforeEach, expect, it, vi } from 'vitest';
import { GymProvider } from '../src/context/GymContext';
import type { useGym } from '../src/context/GymContext';

// Exercise the provider's real operations, billing, restore and persistence queue
// with a manually advanced render and injectable native I/O failures.
const io = vi.hoisted(() => ({
  slots: [] as any[], index: 0, effects: [] as (() => unknown)[],
  sqlite: vi.fn(), write: vi.fn(), get: vi.fn(), put: vi.fn(),
  fs: vi.fn(), platform: { OS: 'android' },
}));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState(initial: unknown) {
    const n = io.index++;
    if (!(n in io.slots)) io.slots[n] = initial;
    return [io.slots[n], (v: any) => { io.slots[n] = typeof v === 'function' ? v(io.slots[n]) : v; }];
  },
  useRef(initial: unknown) { return io.slots[io.index++] ??= { current: initial }; },
  useEffect(fn: () => unknown) { io.effects.push(fn); },
  useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn,
}));
vi.mock('react-native', () => ({ Platform: io.platform }));
vi.mock('../src/services/notificationService', () => ({}));
vi.mock('../src/utils/avatarStorage', () => ({ sanitizeAvatarUri: (v: unknown) => v }));
vi.mock('../src/utils/streamingBackup', () => ({ streamExportBackupToLocalFile: vi.fn() }));
vi.mock('../src/utils/sqliteStorage', () => ({
  readDatabaseEnvelopeFromSqlite: io.sqlite, writeDatabaseEnvelopeToSqlite: io.write,
}));
vi.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///test/', getInfoAsync: io.fs,
}));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: io.get, setItem: io.put, removeItem: vi.fn(async () => {}),
} }));

function render(): ReturnType<typeof useGym> {
  io.index = 0;
  io.effects = [];
  return (GymProvider({ children: null }) as any).props.value;
}
const envelope = (name: string, timestamp: string) => ({
  settings: { gymName: name }, members: [], payments: [], timestamp,
  version: 3, receiptSeq: 1001, memberSeq: 101,
});
const original = envelope('Before', '2026-01-01T00:00:00.000Z');
beforeEach(() => {
  vi.resetAllMocks();
  io.slots = [];
  io.platform.OS = 'android';
  io.sqlite.mockResolvedValue({ status: 'ok', envelope: original });
  io.fs.mockResolvedValue({ exists: false });
  io.get.mockResolvedValue(null);
  io.put.mockResolvedValue(undefined);
  io.write.mockResolvedValue(true);
});
async function start() {
  render();
  io.effects.forEach(fn => fn());
  await vi.waitFor(() => expect(render().isHydrated).toBe(true), { interval: 5 });
  return render();
}
it('recovers a newer fallback even when an older SQLite snapshot opens successfully', async () => {
  const newer = envelope('Recovered', '2026-01-02T00:00:00.000Z');
  io.get.mockImplementation(async key => key === '@royal_gym_database_v3' ? JSON.stringify(newer) : null);
  expect((await start()).settings.gymName).toBe('Recovered');
  expect(io.write).toHaveBeenCalledWith(expect.objectContaining({ settings: expect.objectContaining({ gymName: 'Recovered' }) }), true);
});
it('keeps SQLite on equal timestamps', async () => {
  io.get.mockResolvedValue(JSON.stringify(envelope('Stale', original.timestamp)));
  expect((await start()).settings.gymName).toBe('Before');
});
it.each(['invalid JSON', '{"version":3,"members":[]}'])('never initializes over an unreadable ledger %s', async raw => {
  io.platform.OS = 'web';
  io.sqlite.mockResolvedValue({ status: 'uninitialized' });
  io.get.mockImplementation(async key => key === '@royal_gym_database_v3' ? raw : null);
  expect((await start()).storageWarning?.type).toBe('error');
  expect(io.put).not.toHaveBeenCalled();
});
it('never treats a failed read as empty storage', async () => {
  io.sqlite.mockResolvedValue({ status: 'uninitialized' });
  io.get.mockRejectedValue(new Error('read interrupted'));
  expect((await start()).storageWarning?.type).toBe('error');
  expect(io.write).not.toHaveBeenCalled();
});
