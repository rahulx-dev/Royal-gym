import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('expo-application', () => ({
  getAndroidId: vi.fn().mockReturnValue('mock-android-id-1234'),
}));

vi.mock('expo-secure-store', () => ({
  isAvailableAsync: vi.fn().mockResolvedValue(true),
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

import {
  sha256Bytes,
  computeActivationCode,
  verifyActivationCode,
  isDeviceActivated,
} from '../src/utils/activation';

const MASTER_KEY_FILE = path.resolve(__dirname, '../tools/master-key.local.txt');
const MASTER_ACTIVATION_KEY = fs.existsSync(MASTER_KEY_FILE)
  ? fs.readFileSync(MASTER_KEY_FILE, 'utf8').trim()
  : '';

describe('Offline Device Activation System', () => {
  it('computes deterministic sha256 bytes correctly', () => {
    const bytes = sha256Bytes('TEST_DEVICE');
    expect(bytes).toHaveLength(32);
    expect(bytes.every((b) => b >= 0 && b <= 255)).toBe(true);
  });

  it('computes deterministic 10-char activation key from 8-char device code', () => {
    const deviceCode = 'K7M4-9QX2';
    const key = computeActivationCode(deviceCode);

    expect(key).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/);
    // Deterministic check
    const secondCall = computeActivationCode(deviceCode);
    expect(key).toBe(secondCall);
  });

  it('verifies valid activation key correctly (case and hyphen insensitive)', () => {
    const deviceCode = 'K7M4-9QX2';
    const validKey = computeActivationCode(deviceCode);

    expect(verifyActivationCode(validKey, deviceCode)).toBe(true);
    expect(verifyActivationCode(validKey.toLowerCase(), deviceCode)).toBe(true);
    expect(verifyActivationCode(validKey.replace('-', ''), deviceCode)).toBe(true);
  });

  it('rejects invalid activation keys', () => {
    const deviceCode = 'K7M4-9QX2';
    expect(verifyActivationCode('WRONG-KEY12', deviceCode)).toBe(false);
    expect(verifyActivationCode('12345', deviceCode)).toBe(false);
    expect(verifyActivationCode('', deviceCode)).toBe(false);
  });

  it('always unlocks when Master Emergency Bypass Key is entered on ANY device code', () => {
    if (!MASTER_ACTIVATION_KEY) return;
    const deviceCode1 = 'K7M4-9QX2';
    const deviceCode2 = 'ABCD-EFGH';
    const deviceCode3 = '9999-8888';

    expect(verifyActivationCode(MASTER_ACTIVATION_KEY, deviceCode1)).toBe(true);
    expect(verifyActivationCode(MASTER_ACTIVATION_KEY, deviceCode2)).toBe(true);
    expect(verifyActivationCode(MASTER_ACTIVATION_KEY.toLowerCase(), deviceCode3)).toBe(true);
  });

  it('isDeviceActivated returns false when no valid key is stored in SecureStore or AsyncStorage', async () => {
    const activated = await isDeviceActivated();
    expect(activated).toBe(false);
  });
});
