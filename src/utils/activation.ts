import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  ACTIVATION_SECRET,
  ACTIVATION_CHARSET,
  SECURE_ACTIVATION_KEY,
  SECURE_DEVICE_UUID_KEY,
  MASTER_ACTIVATION_KEY_HASH,
  LEGACY_MASTER_ACTIVATION_KEY_HASH,
  LEGACY_ACTIVATION_SECRET,
} from '../constants/activation';

/**
 * Pure JavaScript SHA-256 implementation
 * 100% offline, zero-dependency, Hermes-compatible byte-level hashing
 */
export function sha256Bytes(ascii: string): number[] {
  function rightRotate(value: number, amount: number): number {
    return (value >>> amount) | (value << (32 - amount));
  }

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  for (let i = 0; i < ascii.length; i++) {
    words[i >> 2] |= (ascii.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
  }
  words[asciiBitLength >> 5] |= 0x80 << (24 - (asciiBitLength % 32));
  words[(((asciiBitLength + 64) >> 9) << 4) + 15] = asciiBitLength;

  const w = new Array(64);
  for (let i = 0; i < words.length; i += 16) {
    const oldHash = hash.slice(0);
    for (let j = 0; j < 64; j++) {
      if (j < 16) {
        w[j] = words[i + j] | 0;
      } else {
        const gamma0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        const gamma1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + gamma0 + w[j - 7] + gamma1) | 0;
      }

      const s1 = rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25);
      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const temp1 = (hash[7] + s1 + ch + k[j] + w[j]) | 0;
      const s0 = rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22);
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
      const temp2 = (s0 + maj) | 0;

      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }

    for (let j = 0; j < 8; j++) {
      hash[j] = (hash[j] + oldHash[j]) | 0;
    }
  }

  const bytes: number[] = [];
  for (let i = 0; i < 8; i++) {
    bytes.push((hash[i] >>> 24) & 0xff);
    bytes.push((hash[i] >>> 16) & 0xff);
    bytes.push((hash[i] >>> 8) & 0xff);
    bytes.push(hash[i] & 0xff);
  }
  return bytes;
}

export function sha256Hex(ascii: string): string {
  const bytes = sha256Bytes(ascii);
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Dual storage helper (SecureStore primary, AsyncStorage fallback)
async function setActivationStorage(key: string, value: string): Promise<void> {
  let secureStored = false;
  if (Platform.OS !== 'web') {
    try {
      const isAvailable = await SecureStore.isAvailableAsync().catch(() => false);
      if (isAvailable) {
        await SecureStore.setItemAsync(key, value);
        secureStored = true;
        // Clean up unencrypted fallback from AsyncStorage if SecureStore succeeded
        await AsyncStorage.removeItem(key).catch(() => {});
      }
    } catch {
      // Non-blocking fallback to AsyncStorage below
    }
  }

  if (!secureStored) {
    try {
      await AsyncStorage.setItem(key, value);
    } catch (err) {
      throw new Error(`Failed to persist activation storage: ${err instanceof Error ? err.message : 'Storage error'}`);
    }
  }
}

async function getActivationStorage(key: string): Promise<string | null> {
  try {
    if (Platform.OS !== 'web') {
      const isAvailable = await SecureStore.isAvailableAsync();
      if (isAvailable) {
        const val = await SecureStore.getItemAsync(key);
        if (val) return val;
      }
    }
  } catch (error) {
    // An interrupted read is not proof that this is a new installation.
    const fallback = await AsyncStorage.getItem(key);
    if (fallback?.trim()) return fallback;
    throw error;
  }
  return AsyncStorage.getItem(key);
}

let cachedDeviceRawId: string | null = null;
let cachedDeviceCode: string | null = null;

/**
 * Retrieves the hardware Android ID or a persistent install UUID.
 */
export async function getDeviceRawId(): Promise<string> {
  if (cachedDeviceRawId) return cachedDeviceRawId;

  if (Platform.OS === 'android') {
    try {
      const androidId = Application.getAndroidId();
      if (androidId && typeof androidId === 'string' && androidId.trim().length > 0) {
        cachedDeviceRawId = androidId.trim().toLowerCase();
        return cachedDeviceRawId;
      }
    } catch {
      // Fall through to UUID fallback
    }
  }

  let storedUuid = await getActivationStorage(SECURE_DEVICE_UUID_KEY);
  if (!storedUuid || storedUuid.trim().length === 0) {
    const randomHex = Math.random().toString(36).substring(2, 12);
    storedUuid = `device_${Date.now()}_${randomHex}`;
    await setActivationStorage(SECURE_DEVICE_UUID_KEY, storedUuid);
  }
  cachedDeviceRawId = storedUuid;
  return cachedDeviceRawId;
}

/**
 * Derives an 8-character, unambiguous uppercase device code formatted as `XXXX-XXXX`.
 * Example: `K7M4-9QX2`
 */
export async function getDeviceCode(): Promise<string> {
  if (cachedDeviceCode) return cachedDeviceCode;
  const rawId = await getDeviceRawId();
  const bytes = sha256Bytes(`ROYAL_DEVICE:${rawId}`);
  let code = '';
  for (let i = 0; i < 8; i++) {
    const idx = bytes[i] % ACTIVATION_CHARSET.length;
    code += ACTIVATION_CHARSET[idx];
  }
  cachedDeviceCode = `${code.slice(0, 4)}-${code.slice(4, 8)}`;
  return cachedDeviceCode;
}

/**
 * Computes the deterministic 10-character activation code for a given device code.
 * Formatted as `XXXXX-XXXXX`.
 * Example: `LYXR3-X3BBA`
 */
export function computeActivationCode(
  deviceCode: string,
  secret: string = ACTIVATION_SECRET
): string {
  const clean = (deviceCode || '')
    .replace(/[^23456789ABCDEFGHJKLMNPQRSTUVWXYZ]/gi, '')
    .toUpperCase();
  if (clean.length !== 8) return '';

  const bytes = sha256Bytes(`ROYAL_ACTIVATE:${secret}:${clean}:${secret}`);
  let code = '';
  for (let i = 0; i < 10; i++) {
    const idx = bytes[i] % ACTIVATION_CHARSET.length;
    code += ACTIVATION_CHARSET[idx];
  }
  return `${code.slice(0, 5)}-${code.slice(5, 10)}`;
}

/**
 * Verifies if the entered code matches this device OR the Emergency Master Key.
 * Case-insensitive, ignores hyphens and spaces.
 */
export function verifyActivationCode(
  enteredCode: string,
  deviceCode: string,
  secret: string = ACTIVATION_SECRET
): boolean {
  if (!enteredCode) return false;

  // Emergency Master Key Check via cryptographically secure SHA-256 hash comparison
  const normalizedMasterInput = enteredCode.trim().toUpperCase();
  const compactMasterInput = normalizedMasterInput.replace(/[-\s]/g, '');
  if (
    sha256Hex(normalizedMasterInput) === MASTER_ACTIVATION_KEY_HASH ||
    sha256Hex(compactMasterInput) === MASTER_ACTIVATION_KEY_HASH
  ) {
    return true;
  }

  const cleanEntered = enteredCode
    .replace(/[^23456789ABCDEFGHJKLMNPQRSTUVWXYZ]/gi, '')
    .toUpperCase();

  if (cleanEntered.length !== 10) return false;

  const expected = computeActivationCode(deviceCode, secret).replace(/-/g, '');
  return cleanEntered === expected;
}

/**
 * Checks whether this device has already been successfully activated.
 */
export async function isDeviceActivated(): Promise<boolean> {
  try {
    const currentDeviceCode = await getDeviceCode();
    const expected = computeActivationCode(currentDeviceCode).replace(/-/g, '');
    const legacyExpected = computeActivationCode(
      currentDeviceCode,
      LEGACY_ACTIVATION_SECRET
    ).replace(/-/g, '');
    const upgradedToken = computeActivationCode(currentDeviceCode);

    const cleanToken = (token: string): string =>
      token.replace(/[^23456789ABCDEFGHJKLMNPQRSTUVWXYZ]/gi, '').toUpperCase();

    const isValidToken = (token: string | null): boolean => {
      if (!token) return false;
      const trimmed = token.trim();
      if (
        trimmed === MASTER_ACTIVATION_KEY_HASH ||
        sha256Hex(trimmed.toUpperCase()) === MASTER_ACTIVATION_KEY_HASH
      ) {
        return true;
      }
      return cleanToken(trimmed) === expected;
    };

    // Legacy tokens (old master hash or old per-device code) prove this device
    // was already activated before rotation. They are upgraded, never re-issued.
    const isLegacyToken = (token: string | null): boolean => {
      if (!token) return false;
      const trimmed = token.trim();
      if (
        trimmed === LEGACY_MASTER_ACTIVATION_KEY_HASH ||
        sha256Hex(trimmed.toUpperCase()) === LEGACY_MASTER_ACTIVATION_KEY_HASH
      ) {
        return true;
      }
      return cleanToken(trimmed) === legacyExpected;
    };

    // 1. Check primary SecureStore
    let secureToken: string | null = null;
    try {
      if (Platform.OS !== 'web') {
        const isAvailable = await SecureStore.isAvailableAsync().catch(() => false);
        if (isAvailable) {
          secureToken = await SecureStore.getItemAsync(SECURE_ACTIVATION_KEY);
        }
      }
    } catch {
      // SecureStore error
    }

    if (isValidToken(secureToken)) {
      return true;
    }
    if (isLegacyToken(secureToken)) {
      await setActivationStorage(SECURE_ACTIVATION_KEY, upgradedToken).catch(() => {});
      return true;
    }

    // 2. Fall back to AsyncStorage if SecureStore was missing or corrupted
    const asyncToken = await AsyncStorage.getItem(SECURE_ACTIVATION_KEY).catch(() => null);
    if (isValidToken(asyncToken)) {
      if (Platform.OS !== 'web' && asyncToken) {
        SecureStore.setItemAsync(SECURE_ACTIVATION_KEY, asyncToken).catch(() => {});
      }
      return true;
    }
    if (isLegacyToken(asyncToken)) {
      await setActivationStorage(SECURE_ACTIVATION_KEY, upgradedToken).catch(() => {});
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Persistently stores the activation token.
 * Master keys are stored only as their SHA-256 hash, never as plaintext.
 */
export async function markDeviceActivated(activationCode: string): Promise<void> {
  const trimmed = (activationCode || '').trim();
  if (sha256Hex(trimmed.toUpperCase()) === MASTER_ACTIVATION_KEY_HASH) {
    await setActivationStorage(SECURE_ACTIVATION_KEY, MASTER_ACTIVATION_KEY_HASH);
    return;
  }
  const clean = trimmed
    .replace(/[^23456789ABCDEFGHJKLMNPQRSTUVWXYZ]/gi, '')
    .toUpperCase();
  await setActivationStorage(SECURE_ACTIVATION_KEY, clean);
}
