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

function enroll(gym: ReturnType<typeof useGym>, paid = 500) {
  return gym.addMember('Test', '', '1 Month Plan', 500, 0, paid, 'CASH');
}
function failWrites() {
  io.write.mockResolvedValue(false);
  io.put.mockRejectedValue(new Error('quota full'));
}
it('does not publish failed refunds, edits, archives, photos or settings', async () => {
  const gym = await start();
  const added = await enroll(gym);
  const before = render();
  const id = added!.member.id;
  failWrites();
  expect(await before.refundPayment(added!.receipt!.receiptNumber)).toBe(false);
  expect(await before.updateMemberPhoto(id, 'file:///test/new.jpg')).toBe(false);
  expect(await before.updateMember(id, { ...added!.member, fullName: 'Other' })).toBe(false);
  expect(await before.deleteMember(id)).toBe(false);
  expect(await before.updateSettings({ gymName: 'New' })).toBe(false);
  const after = render();
  expect(after.members).toEqual(before.members);
  expect(after.payments).toEqual(before.payments);
  expect(after.settings).toEqual(before.settings);
  expect(after.hasDeletedMemberToUndo).toBe(false);
  expect(after.storageWarning?.type).toBe('error');
});
it('holds state until storage confirms and refuses concurrent actions', async () => {
  const gym = await start();
  const added = await enroll(gym);
  let finish!: (ok: boolean) => void;
  io.write.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = gym.refundPayment(added!.receipt!.receiptNumber);
  await vi.waitFor(() => expect(finish).toBeDefined(), { interval: 5 });
  expect(render().payments[0].status).toBe('Completed');
  expect(await gym.deleteMember(added!.member.id)).toBe(false);
  expect(await gym.refundPayment(added!.receipt!.receiptNumber)).toBe(false);
  finish(true);
  expect(await pending).toBe(true);
  expect(render().payments[0].status).toBe('Refunded');
  expect(await gym.refundPayment(added!.receipt!.receiptNumber)).toBe(false);
});
it('rejects an old wipe undo after a new payment on the same member', async () => {
  const gym = await start();
  const { member } = (await enroll(gym, 0))!;
  const snapshot = await gym.wipeMemberDue(member.id);
  expect(snapshot).toBeTruthy();
  expect(await gym.recordCustomPayment(member.id, 100, 'CASH')).toBeTruthy();
  expect(await gym.restoreMemberSnapshot(snapshot!)).toBe(false);
  expect(render().members[0].totalPaid).toBe(100);
});

const replacement = { ...original, app: 'RoyalGym', version: '3.0', exportedAt: original.timestamp } as any;
it('keeps the working dataset if the web safety snapshot cannot be written', async () => {
  io.platform.OS = 'web';
  const gym = await start();
  await enroll(gym);
  io.put.mockImplementation(async key => { if (key.includes('pre_restore')) throw Error('quota'); });
  await expect(gym.restoreBackup(replacement)).rejects.toThrow(/safety backup/i);
  expect(render().members).toHaveLength(1);
});
it('rejects restores that would silently discard records', async () => {
  const gym = await start();
  const duplicate = { id: 'X', fullName: 'Test' };
  for (const bad of [{ members: [duplicate, duplicate] }, { payments: [{ amount: -5 }] }, { paymentCount: 1, payments: undefined }]) {
    await expect(gym.restoreBackup({ ...replacement, ...bad })).rejects.toThrow();
  }
  expect(io.write).not.toHaveBeenCalled();
});
it('serializes restores against other ledger writes and preserves a complete exported payment', async () => {
  const gym = await start();
  await enroll(gym);
  const copy = await render().exportBackup();
  const restore = render().restoreBackup(copy);
  expect(await enroll(gym)).toBeNull();
  expect(await restore).toBe(true);
  const after = await render().exportBackup();
  expect(after.payments).toEqual(copy.payments);
  expect(after.members.map(m => m.id)).toEqual(copy.members.map(m => m.id));
  expect(after.receiptSeq).toBe(copy.receiptSeq);
  expect(after.memberSeq).toBe(copy.memberSeq);
});

it('limits collections on archived members to stored dues without extending the plan', async () => {
  const gym = await start();
  const { member } = (await enroll(gym, 0))!;
  expect(await gym.deleteMember(member.id)).toBe(true);
  expect(render().members[0].dueAmount).toBe(500);
  expect(render().stats.totalPending).toBe(0);
  expect(await gym.updateMember(member.id, { ...member, plan: '12 Months Plan', planDurationMonths: 12 })).toBe(false);
  expect(await gym.recordCustomPayment(member.id, 501, 'UPI')).toBeNull();
  const partial = await gym.recordCustomPayment(member.id, 200, 'CASH');
  expect(partial?.remainingDue).toBe(300);
  expect(render().payments[0].isAdvancePayment).toBe(false);
  expect(await gym.recordCustomPayment(member.id, 301, 'CASH')).toBeNull();
  expect((await gym.recordCustomPayment(member.id, 300, 'UPI'))?.remainingDue).toBe(0);
  expect(await gym.recordCustomPayment(member.id, 1, 'CASH')).toBeNull();
  expect(await gym.markMemberPaid(member.id)).toBeNull();
  expect(render().members[0].nextDueDate).toBe(member.nextDueDate);
  expect(render().members[0].totalPaid).toBe(500);
  expect(render().payments).toHaveLength(2);
  expect(await gym.unarchiveMember(member.id)).toBe(true);
  expect(await gym.recordCustomPayment(member.id, 500, 'UPI')).toBeTruthy();
});

it('applies a partial payment to admission first, even with several months outstanding', async () => {
  const gym = await start();
  const startDate = new Date();
  startDate.setDate(1);
  startDate.setMonth(startDate.getMonth() - 3);
  const { member } = (await gym.addMember('Test', '', '1 Month Plan', 500, 300, 0, 'CASH',
    startDate.getFullYear() + '-' + String(startDate.getMonth() + 1).padStart(2,'0') + '-01'))!;
  expect(member.dueAmount).toBe(2300);
  expect((await gym.recordCustomPayment(member.id, 300, 'UPI'))?.remainingDue).toBe(2000);
  expect(render().members[0].admissionStatus).toBe('Paid');
});

it('handles multi-cycle advances without losing the preferred day or writing unrepresentable dates', async () => {
  const gym = await start();
  const { member } = (await gym.addMember('Test', '', '1 Month Plan', 1, 0, 1, 'CASH'))!;
  const before = render();
  const result = await gym.recordCustomPayment(member.id, 100000, 'UPI');
  expect(result).toBeNull();
  expect(render().payments).toEqual(before.payments);
  expect(render().members[0].nextDueDate).toBe(member.nextDueDate);
  expect((await gym.recordCustomPayment(member.id, 120, 'CASH'))?.receiptNumber).toMatch(/1002$/);
  expect(Number(render().members[0].nextDueDate?.slice(0,4))).toBe(Number(member.nextDueDate?.slice(0,4)) + 10);
});

it('accepts a single enrollment, partial payment and quick payment on concurrent submissions', async () => {
  const gym = await start();
  const [first, repeated] = await Promise.all([enroll(gym, 0), enroll(gym, 0)]);
  expect(first).toBeTruthy();
  expect(repeated).toBeNull();
  const id = first!.member.id;
  const partial = () => gym.recordCustomPayment(id, 100, 'UPI');
  const quick = () => gym.markMemberPaid(id, 'CASH');
  expect((await Promise.all([partial(), partial()])).filter(Boolean)).toHaveLength(1);
  expect((await Promise.all([quick(), quick()])).filter(Boolean)).toHaveLength(1);
  const after = render();
  expect(after.members).toHaveLength(1);
  expect(after.payments.map(p => p.amount)).toEqual([400, 100]);
  expect(after.members[0].totalPaid).toBe(500);
  expect(after.stats.totalCollected).toBe(500);
  expect(after.stats.totalPending).toBe(0);
});
it('does not issue a receipt or consume a number if all writes fail', async () => {
  const gym = await start();
  const member = (await enroll(gym, 0))!.member;
  failWrites();
  expect(await gym.markMemberPaid(member.id)).toBeNull();
  expect(await gym.recordCustomPayment(member.id, 10, 'CASH')).toBeNull();
  expect(await enroll(gym)).toBeNull();
  expect(render().payments).toHaveLength(0);
  expect(render().members).toHaveLength(1);
  io.write.mockResolvedValue(true);
  const added = await enroll(gym);
  expect(added?.member.id).toBe('M-102');
  expect(added?.receipt?.receiptNumber).toMatch(/1001$/);
});
it('keeps unpaid admission through wipe and returns the prior dues on undo', async () => {
  const gym = await start();
  const member = (await gym.addMember('Test', '', '1 Month Plan', 500, 300, 0))!.member;
  const snapshot = (await gym.wipeMemberDue(member.id))!;
  expect(render().members[0].dueAmount).toBe(300);
  expect(await gym.restoreMemberSnapshot(snapshot)).toBe(true);
  expect(render().members[0].dueAmount).toBe(800);
  expect(render().payments).toHaveLength(0);
});
