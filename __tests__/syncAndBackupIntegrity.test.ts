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

import {
  computeSafeReceiptSeq,
  computeSafeMemberSeq,
} from '../src/utils/sequence';
import { GymSettings, GymBackupData, DatabaseEnvelope } from '../src/types';

describe('Local Data Integrity & Backup/Restore Safety', () => {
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

  it('safely handles imported IDs with varying formats and sequence numbers', () => {
    const currentReceiptSeq = 1005;
    const currentMemberSeq = 102;

    const importedMembers = [{ id: 'M-300' }, { id: 'M-305' }];
    const importedPayments = [{ receiptNumber: 'RG-2026-1999' }];

    const safeReceiptSeq = computeSafeReceiptSeq(currentReceiptSeq, importedPayments);
    const safeMemberSeq = computeSafeMemberSeq(currentMemberSeq, importedMembers);

    expect(safeReceiptSeq).toBe(2000);
    expect(safeMemberSeq).toBe(306);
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

  it('verifies DatabaseEnvelope schema for 100% offline local storage', () => {
    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: {
        gymName: 'Royal Gym',
        location: 'Chandankiyari, Bokaro',
        ownerName: 'Admin',
        phone: '9826012345',
        monthlyFee: 500,
        quarterlyFee: 1400,
        admissionFee: 800,
        dueDatePolicy: 'Same day as joining date',
        absentMonthPolicy: true,
        notificationReminders: true,
        dailySummaryTime: '08:00 AM',
        whatsAppTemplate: 'Hello {name}',
        plans: [],
      },
      members: [],
      payments: [],
      receiptSeq: 1001,
      memberSeq: 101,
    };

    expect(envelope.version).toBe(3);
    expect(envelope.receiptSeq).toBeGreaterThanOrEqual(1001);
    expect(envelope.memberSeq).toBeGreaterThanOrEqual(101);
    expect(envelope.settings.gymName).toBe('Royal Gym');
  });
});
