import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const memoryStore = vi.hoisted(() => new Map<string, string>());

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

vi.mock('expo-application', () => ({
  getAndroidId: vi.fn().mockReturnValue('probe-android-id-1234'),
}));

vi.mock('expo-secure-store', () => ({
  isAvailableAsync: vi.fn().mockResolvedValue(false),
  getItemAsync: vi.fn(async (k: string) => (memoryStore.has(k) ? memoryStore.get(k)! : null)),
  setItemAsync: vi.fn(async (k: string, v: string) => {
    memoryStore.set(k, v);
  }),
  deleteItemAsync: vi.fn(async (k: string) => {
    memoryStore.delete(k);
  }),
}));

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
  verifyActivationCode,
  computeActivationCode,
  isDeviceActivated,
  markDeviceActivated,
  getDeviceCode,
  sha256Hex,
} from '../src/utils/activation';
import {
  MASTER_ACTIVATION_KEY_HASH,
  SECURE_ACTIVATION_KEY,
  LEGACY_ACTIVATION_SECRET,
} from '../src/constants/activation';

const readRoot = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

/** Reads the leaked master key from git history only. It is never stored in tracked files. */
function getOldMasterKeyFromGitHistory(): string | null {
  try {
    const html = execSync('git show 03a8739:tools/activator.html', {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const m = html.match(/<b>\s*([A-Za-z0-9-]{10,})\s*<\/b>/);
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
}

describe('Cycle 3 security: master key rotation and no plaintext key in the repo', () => {
  beforeEach(() => {
    memoryStore.clear();
  });

  it('S1: leaked activator tool is gone and the old master key is rejected', () => {
    expect(fs.existsSync(path.resolve(__dirname, '../tools/activator.html'))).toBe(false);

    const oldKey = getOldMasterKeyFromGitHistory();
    expect(oldKey).toBeTruthy();
    expect(readRoot('__tests__/activation.test.ts')).not.toContain(oldKey!);
    expect(readRoot('src/constants/activation.ts')).not.toContain(oldKey!);
    expect(sha256Hex(oldKey!.toUpperCase())).not.toBe(MASTER_ACTIVATION_KEY_HASH);
    expect(verifyActivationCode(oldKey!, 'K7M4-9QX2')).toBe(false);
  });

  it('S2: rotated master key (local only) activates, and master activation survives restart', async () => {
    const keyPath = path.resolve(__dirname, '../tools/master-key.local.txt');
    expect(fs.existsSync(keyPath)).toBe(true);
    const newKey = fs.readFileSync(keyPath, 'utf8').trim();
    expect(verifyActivationCode(newKey, 'K7M4-9QX2')).toBe(true);
    expect(verifyActivationCode(newKey.toLowerCase(), 'ABCD-EFGH')).toBe(true);

    await markDeviceActivated(newKey);
    expect(await isDeviceActivated()).toBe(true);
    const stored = memoryStore.get(SECURE_ACTIVATION_KEY);
    expect(stored).toBe(MASTER_ACTIVATION_KEY_HASH);
    expect(stored).not.toContain(newKey);
  });

  it('S3: devices activated before rotation stay unlocked and migrate to the new key', async () => {
    const oldHash = 'ac10b83e048a33d581fce00e05d96d7f76dd30809f6262d17db9784d49199b36';
    memoryStore.set(SECURE_ACTIVATION_KEY, oldHash);
    expect(await isDeviceActivated()).toBe(true);
    const upgraded = memoryStore.get(SECURE_ACTIVATION_KEY);
    expect(upgraded).not.toBe(oldHash);

    // Legacy per-device code computed with the old secret must also migrate
    memoryStore.clear();
    const deviceCode = await getDeviceCode();
    const legacyCode = computeActivationCode(deviceCode, LEGACY_ACTIVATION_SECRET).replace(/-/g, '');
    memoryStore.set(SECURE_ACTIVATION_KEY, legacyCode);
    expect(await isDeviceActivated()).toBe(true);
    expect(memoryStore.get(SECURE_ACTIVATION_KEY)).not.toBe(legacyCode);
  });
});

describe('Cycle 3 durability: receipt only after durable save', () => {
  it('D1: payment receipt functions persist before returning a receipt and roll back on save failure', () => {
    const ctx = readRoot('src/context/GymContext.tsx');
    const markIdx = ctx.indexOf('const markMemberPaid');
    const recordIdx = ctx.indexOf('const recordCustomPayment');
    expect(markIdx).toBeGreaterThan(0);
    expect(recordIdx).toBeGreaterThan(markIdx);
    expect(ctx.slice(markIdx, markIdx + 80)).toContain('async');
    expect(ctx.slice(recordIdx, recordIdx + 80)).toContain('async');

    const markBlock = ctx.slice(markIdx, recordIdx);
    expect(markBlock).not.toContain('commitImmediateStateAndPersist(');
    expect(markBlock).toContain('await persistAndCommitState(');
    expect(markBlock).toContain('if (!saved)');
    expect(markBlock).toMatch(/receiptSeqRef\.current = prevReceiptSeq/);

    const refundIdx = ctx.indexOf('const refundPayment');
    const recordBlock = ctx.slice(recordIdx, refundIdx);
    expect(recordBlock).not.toContain('commitImmediateStateAndPersist(');
    expect(recordBlock).toContain('await persistAndCommitState(');
    expect(recordBlock).toContain('if (!saved)');

    const addIdx = ctx.indexOf('const addMember');
    expect(ctx.slice(addIdx, addIdx + 60)).toContain('async');
    const addBlock = ctx.slice(addIdx, ctx.indexOf('const updateMemberPhoto'));
    expect(addBlock).not.toContain('commitImmediateStateAndPersist(');
    expect(addBlock).toContain('await persistAndCommitState(');
    expect(addBlock).toContain('memberSeqRef.current = prevMemberSeq');

    // Double-tap guard: one payment action at a time
    expect(ctx.match(/if \(paymentActionInFlightRef\.current\) return null;/g)?.length).toBe(3);
    expect(ctx).toContain('paymentActionInFlightRef.current = false');
  });

  it('D2: every screen awaits payment before showing the receipt', () => {
    const files = [
      'src/app/(tabs)/index.tsx',
      'src/app/(tabs)/members.tsx',
      'src/app/(tabs)/payments.tsx',
      'src/app/member/[id].tsx',
    ];
    for (const f of files) {
      const src = readRoot(f);
      expect(src).not.toMatch(/=\s*markMemberPaid\(/);
      expect(src).not.toMatch(/=\s*recordCustomPayment\(/);
      expect(src).toMatch(/await (markMemberPaid|recordCustomPayment)\(/);
    }
    const index = readRoot('src/app/(tabs)/index.tsx');
    expect(index).toContain('await markMemberPaid(');
    expect(index).toMatch(/if \(receipt\.amount > 0\)/);
    expect(index).toContain('await addMember(');
    expect(readRoot('src/app/add-member.tsx')).toContain('await addMember(');
    expect(readRoot('src/app/(tabs)/members.tsx')).toContain('await addMember(');
  });
});

describe('Cycle 3 cleanup: dead code removed', () => {
  it('C1: unused readLargeUtf8FileChunked helper and dead ternary are removed', () => {
    expect(readRoot('src/utils/streamingBackup.ts')).not.toContain('readLargeUtf8FileChunked');
    const ctx = readRoot('src/context/GymContext.tsx');
    expect(ctx).not.toContain('refreshTick >= 0 ? new Date() : new Date()');
  });
});
