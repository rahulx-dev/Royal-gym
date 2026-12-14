import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const {
  mockGetInfoAsync,
  mockMakeDirectoryAsync,
  mockCopyAsync,
  mockWriteAsStringAsync,
  mockReadAsStringAsync,
  mockExecAsync,
  mockCancelAll,
  mockScheduleNotif,
  mockGetPermissions,
} = vi.hoisted(() => ({
  mockGetInfoAsync: vi.fn(),
  mockMakeDirectoryAsync: vi.fn(),
  mockCopyAsync: vi.fn(),
  mockWriteAsStringAsync: vi.fn(),
  mockReadAsStringAsync: vi.fn(),
  mockExecAsync: vi.fn(),
  mockCancelAll: vi.fn(),
  mockScheduleNotif: vi.fn(),
  mockGetPermissions: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({}));

vi.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///data/user/0/com.royal.gym/files/',
  cacheDirectory: 'file:///data/user/0/com.royal.gym/cache/',
  EncodingType: { Base64: 'base64' },
  getInfoAsync: mockGetInfoAsync,
  makeDirectoryAsync: mockMakeDirectoryAsync,
  copyAsync: mockCopyAsync,
  writeAsStringAsync: mockWriteAsStringAsync,
  readAsStringAsync: mockReadAsStringAsync,
  deleteAsync: vi.fn(),
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(async () => ({
    execAsync: mockExecAsync,
    getAllAsync: vi.fn().mockResolvedValue([]),
    getFirstAsync: vi.fn().mockResolvedValue({ cnt: 0 }),
  })),
}));

vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
  getPermissionsAsync: mockGetPermissions,
  requestPermissionsAsync: vi.fn().mockResolvedValue({ status: 'granted' }),
  cancelAllScheduledNotificationsAsync: mockCancelAll,
  scheduleNotificationAsync: mockScheduleNotif,
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationPriority: { HIGH: 'high' },
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
}));

import { sanitizeAvatarUri } from '../src/utils/format';
import {
  readAvatarAsBase64DataUri,
  persistBase64AvatarToFile,
  migrateLegacyAvatarToPersistentFile,
} from '../src/utils/avatarStorage';
import { filterMonthTransactionsForTab } from '../src/utils/stats';
import { syncDueNotifications } from '../src/services/notificationService';
import * as sqliteStorage from '../src/utils/sqliteStorage';
import { Member, PaymentTransaction } from '../src/types';

describe('Batch 3D Reproduction — Security, Privacy, Durability & Search Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sqliteStorage.resetSqliteTrackingForTests();
    mockGetInfoAsync.mockResolvedValue({ exists: true });
    mockMakeDirectoryAsync.mockResolvedValue(undefined);
    mockExecAsync.mockResolvedValue(undefined);
    mockGetPermissions.mockResolvedValue({ status: 'granted' });
  });

  it('H17 + M27: confines avatar URIs to safe local avatars/ paths, caps size, and avoids storing raw base64 on write failure', async () => {
    // Reject remote URLs and path traversal
    expect(sanitizeAvatarUri('https://evil.example/pixel.png')).toBeUndefined();
    expect(sanitizeAvatarUri('file:///data/user/0/com.royal.gym/files/avatars/../../etc/passwd')).toBeUndefined();

    // Reject exporting arbitrary device files outside avatars directory
    mockReadAsStringAsync.mockResolvedValue('c2VjcmV0');
    expect(await readAvatarAsBase64DataUri('file:///etc/passwd')).toBeNull();
    expect(mockReadAsStringAsync).not.toHaveBeenCalled();

    // Reject migrating arbitrary external file URIs
    expect(await migrateLegacyAvatarToPersistentFile('file:///etc/passwd')).toBeUndefined();
    expect(mockCopyAsync).not.toHaveBeenCalled();

    // Reject oversized base64 (> 2MB decoded ~ 2.8MB chars) and never return raw base64 if disk write throws
    const oversized = `data:image/jpeg;base64,${'A'.repeat(3_000_000)}`;
    expect(await persistBase64AvatarToFile(oversized)).toBeUndefined();

    mockWriteAsStringAsync.mockRejectedValueOnce(new Error('ENOSPC'));
    const validSmall = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    expect(await persistBase64AvatarToFile(validSmall)).toBeUndefined();
  });

  it('M26: concurrent syncDueNotifications calls serialize instead of racing cancel+schedule', async () => {
    const order: string[] = [];
    mockCancelAll.mockImplementation(async () => {
      order.push('cancel-start');
      await new Promise((r) => setTimeout(r, 15));
      order.push('cancel-end');
    });
    mockScheduleNotif.mockImplementation(async () => {
      order.push('schedule');
      return 'n1';
    });

    const member: Member = {
      id: 'M-N1',
      fullName: 'Due Member',
      phone: '9876543210',
      initials: 'DM',
      status: 'PENDING',
      dueAmount: 500,
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 0,
      joinedDate: '01 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      history: [],
    };

    await Promise.all([
      syncDueNotifications([member], true, '08:00 AM', 'Royal Gym', true),
      syncDueNotifications([member], true, '08:00 AM', 'Royal Gym', true),
    ]);

    expect(order).toEqual([
      'cancel-start',
      'cancel-end',
      'schedule',
      'cancel-start',
      'cancel-end',
      'schedule',
    ]);
  });

  it('M11 + L8: transaction search matches +91 and space-separated phone queries cleanly', () => {
    const txns: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-1001',
        memberId: 'M-1',
        memberName: 'Amit Sharma',
        memberPhone: '9876543210',
        memberInitials: 'AS',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '14 Dec 2026',
        time: '10:00 AM',
        status: 'Completed',
      },
    ];

    expect(filterMonthTransactionsForTab(txns, 'ALL', '+91 9876543210')).toHaveLength(1);
    expect(filterMonthTransactionsForTab(txns, 'ALL', '98765 43210')).toHaveLength(1);
  });

  it('L10 + L11 + L12: SQLite uses synchronous=FULL, Sentry scrubber strips PII, and .gitignore ignores plain .env', async () => {
    await sqliteStorage.readDatabaseEnvelopeFromSqlite();
    expect(mockExecAsync).toHaveBeenCalledWith(expect.stringContaining('PRAGMA synchronous = FULL'));

    const gitignore = fs.readFileSync(path.resolve(__dirname, '../.gitignore'), 'utf8');
    expect(gitignore.split(/\r?\n/).some((line) => line.trim() === '.env')).toBe(true);

    const scrubberMod = await import('../src/utils/sentryScrubber' as string).catch(() => null);
    expect(scrubberMod).not.toBeNull();
    const cleaned = scrubberMod.scrubSentryEvent({
      message: 'Failed saving member 9876543210',
      user: { email: 'owner@example.com', ip_address: '1.2.3.4', id: 'device-1' },
      request: { headers: { Authorization: 'Bearer secret' }, cookies: 'a=b' },
      extra: { rawMembers: [{ fullName: 'Secret' }] },
    });
    expect(cleaned.user?.email).toBeUndefined();
    expect(cleaned.user?.ip_address).toBeUndefined();
    expect(cleaned.request?.headers).toBeUndefined();
    expect(cleaned.request?.cookies).toBeUndefined();
    expect(cleaned.message).not.toContain('9876543210');
  });
});
