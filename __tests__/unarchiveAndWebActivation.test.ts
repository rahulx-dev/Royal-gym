import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));

vi.mock('expo-application', () => ({
  getAndroidId: vi.fn().mockReturnValue('web-ignored-id'),
}));

vi.mock('expo-secure-store', () => ({
  isAvailableAsync: vi.fn().mockResolvedValue(false),
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

const memoryStore = vi.hoisted(() => new Map<string, string>());

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => (memoryStore.has(key) ? memoryStore.get(key)! : null)),
    setItem: vi.fn(async (key: string, value: string) => {
      memoryStore.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      memoryStore.delete(key);
    }),
  },
}));

import {
  getDeviceCode,
  computeActivationCode,
  isDeviceActivated,
  markDeviceActivated,
} from '../src/utils/activation';
import { processRecurringBilling, restoreArchivedMember } from '../src/utils/billing';
import { GymSettings, Member } from '../src/types';

const SETTINGS: GymSettings = {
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

const REFERENCE = new Date(2026, 11, 14, 10, 0, 0);

const buildArchivedMember = (overrides: Partial<Member> = {}): Member => ({
  id: 'M-ARCH',
  fullName: 'Archived Member',
  phone: '9876543210',
  initials: 'AM',
  status: 'PAID',
  dueAmount: 0,
  dueStatusText: 'Archived Member',
  plan: '1 Month Plan',
  planFee: 500,
  totalPaid: 2000,
  joinedDate: '05 Apr 2026',
  admissionFee: 0,
  admissionStatus: 'Paid',
  billingStartDate: '2026-04-05',
  nextDueDate: '2026-08-05',
  lastBilledPeriod: 'July 2026',
  isArchived: true,
  history: [],
  ...overrides,
});

describe('H1 — Restoring an archived member never back-bills archived months', () => {
  it('steps the elapsed anchor to the next future cycle and charges nothing for the gap', () => {
    const restored = restoreArchivedMember(buildArchivedMember(), SETTINGS, REFERENCE);

    expect(restored.isArchived).toBe(false);
    expect(restored.dueAmount).toBe(0);
    expect(restored.status).toBe('PAID');
    expect(restored.nextDueDate).toBe('2027-01-05');
    expect(restored.lastBilledPeriod).toBe('December 2026');

    const rollover = processRecurringBilling(
      [restored],
      SETTINGS,
      () => 'RG-UNARCHIVE-1',
      new Date(2026, 11, 14, 12, 0, 0)
    );
    expect(rollover.updatedMembers[0].dueAmount).toBe(0);
    expect(rollover.newTransactions).toHaveLength(0);
  });

  it('does not accrue a year of arrears when the anchor is years old', () => {
    const restored = restoreArchivedMember(
      buildArchivedMember({
        joinedDate: '05 Jan 2024',
        billingStartDate: '2024-01-05',
        nextDueDate: '2024-01-05',
        lastBilledPeriod: 'December 2023',
      }),
      SETTINGS,
      REFERENCE
    );

    expect(restored.dueAmount).toBe(0);
    expect(restored.nextDueDate).toBe('2027-01-05');

    const rollover = processRecurringBilling(
      [restored],
      SETTINGS,
      () => 'RG-UNARCHIVE-2',
      new Date(2026, 11, 14, 12, 0, 0)
    );
    expect(rollover.updatedMembers[0].dueAmount).toBe(0);
  });

  it('keeps an existing unpaid balance and only moves the anchor forward', () => {
    const restored = restoreArchivedMember(
      buildArchivedMember({
        status: 'PENDING',
        dueAmount: 750,
        dueStatusText: 'Due ₹750',
        nextDueDate: '2026-10-05',
      }),
      SETTINGS,
      REFERENCE
    );

    expect(restored.dueAmount).toBe(750);
    expect(restored.status).toBe('PENDING');
    expect(restored.nextDueDate).toBe('2027-01-05');
  });

  it('leaves an already-future anchor and billed period untouched', () => {
    const restored = restoreArchivedMember(
      buildArchivedMember({
        nextDueDate: '2027-03-05',
        lastBilledPeriod: 'February 2027',
      }),
      SETTINGS,
      REFERENCE
    );

    expect(restored.isArchived).toBe(false);
    expect(restored.nextDueDate).toBe('2027-03-05');
    expect(restored.lastBilledPeriod).toBe('February 2027');
  });
});

describe('H2 — Web build requires license activation', () => {
  beforeEach(() => {
    memoryStore.clear();
  });

  it('stays locked on web until a valid activation key is stored', async () => {
    expect(await isDeviceActivated()).toBe(false);

    const deviceCode = await getDeviceCode();
    await markDeviceActivated(computeActivationCode(deviceCode));

    expect(await isDeviceActivated()).toBe(true);
  });

  it('registers only one root index for locked deep links and guards all private routes', () => {
    const read = (screen: string) =>
      fs.readFileSync(path.resolve(__dirname, '../src/app', screen), 'utf8');
    const layout = read('_layout.tsx');
    expect(layout).toContain('const unlocked = isHydrated && isSessionUnlocked');
    expect(layout).toMatch(/<Stack\.Protected guard=\{!unlocked\}>\s*<Stack.Screen name="index"/);
    const privateGroup = layout.split('<Stack.Protected guard={unlocked}>')[1].split('</Stack.Protected>')[0];
    for (const route of ['(tabs)', 'member/[id]', 'add-member']) {
      expect(privateGroup).toContain('name="' + route + '"');
    }
    for (const path of ['(tabs)/_layout.tsx', 'member/[id].tsx', 'add-member.tsx']) {
      expect(read(path)).not.toContain("router.replace('/')");
    }
    expect(read('index.tsx')).not.toContain("router.replace('/(tabs)')");
  });

  it('root index, tab layout, add-member and member screens have no web bypass', () => {
    const read = (rel: string) =>
      fs.readFileSync(path.resolve(__dirname, '../src', rel), 'utf8');

    const rootIndex = read('app/index.tsx');
    expect(rootIndex).not.toContain("isWeb ||");
    expect(rootIndex).toContain('await isDeviceActivated()');

    expect(read('app/(tabs)/_layout.tsx')).not.toContain("Platform.OS !== 'web'");
    expect(read('app/add-member.tsx')).not.toContain("Platform.OS !== 'web'");
    expect(read('app/member/[id].tsx')).not.toContain("Platform.OS !== 'web'");
    expect(read('context/GymContext.tsx')).not.toContain(
      "useState(Platform.OS === 'web')"
    );
  });
});
