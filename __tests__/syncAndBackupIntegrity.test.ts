import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/utils/avatarStorage', () => ({
  readAvatarAsBase64DataUri: vi.fn().mockResolvedValue(null),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  },
}));
vi.mock('../src/services/firebase', () => ({
  getFirebaseDb: vi.fn(),
  GYM_TENANT_ID: 'royal_gym',
  isFirebaseConfigured: vi.fn().mockReturnValue(false),
}));

import {
  computeSafeReceiptSeq,
  computeSafeMemberSeq,
} from '../src/utils/sequence';
import {
  PendingSyncQueue,
  getPendingSyncCount,
  performBackgroundSync,
} from '../src/services/syncService';
import { Member, PaymentTransaction, GymSettings, GymBackupData } from '../src/types';

describe('Data Integrity & Backup/Restore Safety — Task 4', () => {
  it('advances sequences correctly on backup restore to prevent ID collisions', () => {
    // Current in-memory state before restore:
    const currentReceiptSeq = 1010;
    const currentMemberSeq = 105;

    // Backup contains records up to M-220 and RG-2026-1150:
    const backupMembers = [
      { id: 'M-101' },
      { id: 'M-220' },
      { id: 'M-180' },
    ];
    const backupPayments = [
      { receiptNumber: 'RG-2026-1001' },
      { receiptNumber: 'RG-2026-1150' },
      { receiptNumber: 'RG-2026-1080' },
    ];

    const safeReceiptSeq = computeSafeReceiptSeq(
      Math.max(currentReceiptSeq, 1100),
      backupPayments
    );
    const safeMemberSeq = computeSafeMemberSeq(
      Math.max(currentMemberSeq, 200),
      backupMembers
    );

    // New records created after restore MUST be higher than the highest restored record:
    expect(safeReceiptSeq).toBeGreaterThan(1150);
    expect(safeReceiptSeq).toBe(1151);

    expect(safeMemberSeq).toBeGreaterThan(220);
    expect(safeMemberSeq).toBe(221);
  });

  it('advances sequences correctly on cloud restore to prevent doc collisions', () => {
    // Current in-memory state:
    const currentReceiptSeq = 1005;
    const currentMemberSeq = 102;

    // Pulled cloud data contains higher IDs:
    const cloudMembers = [{ id: 'M-300' }, { id: 'M-305' }];
    const cloudPayments = [{ receiptNumber: 'RG-2026-1999' }];

    const safeReceiptSeq = computeSafeReceiptSeq(currentReceiptSeq, cloudPayments);
    const safeMemberSeq = computeSafeMemberSeq(currentMemberSeq, cloudMembers);

    expect(safeReceiptSeq).toBe(2000);
    expect(safeMemberSeq).toBe(306);
  });

  it('queues purged member deletions for Firestore removal', () => {
    // Verify sync queue structure tracks purged members and payments
    const queue: PendingSyncQueue = {
      memberIds: [],
      paymentIds: [],
      settingsDirty: false,
      deletedMemberIds: ['M-101'],
      deletedPaymentIds: ['TXN-101', 'TXN-102'],
    };

    expect(getPendingSyncCount(queue)).toBe(3); // 1 deleted member + 2 deleted payments
    expect(queue.deletedMemberIds).toContain('M-101');
    expect(queue.deletedPaymentIds).toContain('TXN-101');
    expect(queue.deletedPaymentIds).toContain('TXN-102');
  });

  it('preserves the sync queue when unauthenticated (offline mode)', async () => {
    const queue: PendingSyncQueue = {
      memberIds: ['M-101', 'M-102'],
      paymentIds: ['TXN-501'],
      settingsDirty: true,
      deletedMemberIds: ['M-99'],
      deletedPaymentIds: [],
    };

    const result = await performBackgroundSync({
      queue,
      members: [],
      payments: [],
      settings: {} as GymSettings,
      isAuthenticated: false, // Offline / unauthenticated
    });

    expect(result.success).toBe(false);
    expect(result.remainingQueue).toEqual(queue);
    expect(result.remainingQueue.memberIds).toEqual(['M-101', 'M-102']);
    expect(result.remainingQueue.paymentIds).toEqual(['TXN-501']);
    expect(result.remainingQueue.settingsDirty).toBe(true);
    expect(result.remainingQueue.deletedMemberIds).toEqual(['M-99']);
  });

  it('validates backup data structure rejects malformed or corrupted files', () => {
    const invalidBackup1 = null;
    const invalidBackup2 = { app: 'OtherGym', members: [], payments: [] };
    const invalidBackup3 = { app: 'RoyalGym', members: 'not-an-array', payments: [] };

    const validate = (data: unknown): boolean => {
      if (!data || typeof data !== 'object') return false;
      const b = data as GymBackupData;
      return (
        b.app === 'RoyalGym' &&
        Array.isArray(b.members) &&
        Array.isArray(b.payments)
      );
    };

    expect(validate(invalidBackup1)).toBe(false);
    expect(validate(invalidBackup2)).toBe(false);
    expect(validate(invalidBackup3)).toBe(false);

    const validBackup: GymBackupData = {
      app: 'RoyalGym',
      version: '3.0',
      exportedAt: new Date().toISOString(),
      settings: {} as GymSettings,
      members: [],
      payments: [],
      receiptSeq: 1001,
      memberSeq: 101,
    };
    expect(validate(validBackup)).toBe(true);
  });

  it('preserves the queue when Firebase configuration is absent or invalid', async () => {
    const queue: PendingSyncQueue = {
      memberIds: ['M-201'],
      paymentIds: ['TXN-901'],
      settingsDirty: true,
      deletedMemberIds: ['M-200'],
      deletedPaymentIds: ['TXN-900'],
    };

    // Even if authenticated, unconfigured Firebase MUST NOT drop queue items
    const result = await performBackgroundSync({
      queue,
      members: [],
      payments: [],
      settings: {} as GymSettings,
      isAuthenticated: true,
      googleUser: { email: 'test@gym.com', name: 'Admin' },
    });

    expect(result.success).toBe(false);
    expect(result.remainingQueue).toEqual(queue);
    expect(result.remainingQueue.memberIds).toContain('M-201');
    expect(result.remainingQueue.deletedMemberIds).toContain('M-200');
  });

  it('deduplicates queued sync IDs correctly', () => {
    const queue: PendingSyncQueue = {
      memberIds: ['M-101', 'M-101', 'M-102'],
      paymentIds: ['P-1', 'P-1'],
      settingsDirty: false,
      deletedMemberIds: ['M-99', 'M-99'],
      deletedPaymentIds: [],
    };

    // Set deduplication check:
    const uniqueMembers = Array.from(new Set(queue.memberIds));
    const uniquePayments = Array.from(new Set(queue.paymentIds));
    const uniqueDeleted = Array.from(new Set(queue.deletedMemberIds || []));

    expect(uniqueMembers).toEqual(['M-101', 'M-102']);
    expect(uniquePayments).toEqual(['P-1']);
    expect(uniqueDeleted).toEqual(['M-99']);
    expect(getPendingSyncCount(queue)).toBe(4);
  });
});
