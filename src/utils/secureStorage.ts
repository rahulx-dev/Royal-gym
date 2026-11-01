import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Expo SecureStore keys MUST only contain alphanumeric characters, ".", "-", and "_"
const STORAGE_PREFIX = 'royal_gym_sec_';
const LOCKOUT_KEY = 'lockout_until_v1';
const ATTEMPTS_KEY = 'failed_attempts_v1';
const BASE_MAX_ATTEMPTS = 5;
const MAX_LOCKOUT_MS = 10 * 60 * 1000; // 10 minutes maximum cap

// Dedicated keys for Device Activation rate-limiting
const ACTIVATION_ATTEMPTS_KEY = 'act_failed_attempts_v1';
const ACTIVATION_LOCKOUT_KEY = 'act_lockout_until_v1';

const sanitizeSecureKey = (key: string): string => {
  const cleaned = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${STORAGE_PREFIX}${cleaned}`;
};

let secureAvailableCache: boolean | null = null;

// Safe check for SecureStore availability (Web / non-native fallback with in-memory caching)
const isSecureStoreAvailable = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;
  if (secureAvailableCache !== null) return secureAvailableCache;
  try {
    secureAvailableCache = await SecureStore.isAvailableAsync();
    return secureAvailableCache;
  } catch {
    secureAvailableCache = false;
    return false;
  }
};

// Fast salted hashing for local PIN protection
export const hashPin = (pin: string): string => {
  const salt = 'RG_SALT_2024_#$!_SECURE';
  let hash = 0x811c9dc5;
  const str = `${salt}:${pin}:${salt}`;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return `hash_${(hash >>> 0).toString(16)}`;
};

export const setSecureItem = async (key: string, value: string): Promise<void> => {
  const fullKey = sanitizeSecureKey(key);
  try {
    if (Platform.OS !== 'web') {
      const secureAvailable = await isSecureStoreAvailable();
      if (secureAvailable) {
        await SecureStore.setItemAsync(fullKey, value);
        return;
      }
    }
    // Fallback for web or devices where hardware keystore is unavailable
    await AsyncStorage.setItem(fullKey, value);
  } catch (err) {
    console.warn(`Failed to setSecureItem for key "${key}":`, err);
    throw err;
  }
};

export const getSecureItem = async (key: string): Promise<string | null> => {
  const fullKey = sanitizeSecureKey(key);
  if (Platform.OS !== 'web') {
    const secureAvailable = await isSecureStoreAvailable();
    if (secureAvailable) {
      return await SecureStore.getItemAsync(fullKey);
    }
  }
  return await AsyncStorage.getItem(fullKey);
};

export const deleteSecureItem = async (key: string): Promise<void> => {
  const fullKey = sanitizeSecureKey(key);
  if (Platform.OS !== 'web') {
    const secureAvailable = await isSecureStoreAvailable();
    if (secureAvailable) {
      await SecureStore.deleteItemAsync(fullKey).catch(() => {});
    }
  }
  await AsyncStorage.removeItem(fullKey).catch(() => {});
};

export const verifyOwnerPin = async (pin: string): Promise<boolean> => {
  const cleanPin = (pin || '').trim().replace(/[^0-9]/g, '');
  if (cleanPin.length !== 4) return false;
  const storedHash = await getSecureItem('owner_pin_hash');
  if (!storedHash) return false;
  return hashPin(cleanPin) === storedHash;
};

export interface LockoutStatus {
  isLocked: boolean;
  remainingSeconds: number;
}

const getLockoutDurationMs = (attempts: number): number => {
  if (attempts >= 15) return 10 * 60 * 1000; // 10 minutes
  if (attempts >= 10) return 2 * 60 * 1000;  // 2 minutes
  return 30 * 1000;                          // 30 seconds
};

export const checkLockoutStatus = async (): Promise<LockoutStatus> => {
  try {
    const lockedUntilStr = await getSecureItem(LOCKOUT_KEY);
    if (!lockedUntilStr) return { isLocked: false, remainingSeconds: 0 };

    const lockedUntil = parseInt(lockedUntilStr, 10);
    const now = Date.now();
    if (!isNaN(lockedUntil) && now < lockedUntil) {
      const diffMs = lockedUntil - now;
      // Protection against backward clock drift or manipulation:
      if (diffMs > MAX_LOCKOUT_MS) {
        await deleteSecureItem(LOCKOUT_KEY);
        return { isLocked: false, remainingSeconds: 0 };
      }
      const remainingSeconds = Math.min(Math.ceil(diffMs / 1000), 600);
      return { isLocked: true, remainingSeconds };
    }
    // Lockout window expired: clear lock timestamp, but retain attempts count for progressive backoff
    await deleteSecureItem(LOCKOUT_KEY);
    return { isLocked: false, remainingSeconds: 0 };
  } catch {
    return { isLocked: false, remainingSeconds: 0 };
  }
};

export const recordFailedAttempt = async (): Promise<{ isNowLocked: boolean; remainingSeconds: number }> => {
  try {
    const attemptsStr = await getSecureItem(ATTEMPTS_KEY);
    const currentAttempts = (parseInt(attemptsStr || '0', 10) || 0) + 1;
    await setSecureItem(ATTEMPTS_KEY, String(currentAttempts));

    if (currentAttempts >= BASE_MAX_ATTEMPTS) {
      const durationMs = getLockoutDurationMs(currentAttempts);
      const lockUntil = Date.now() + durationMs;
      await setSecureItem(LOCKOUT_KEY, String(lockUntil));
      return { isNowLocked: true, remainingSeconds: Math.ceil(durationMs / 1000) };
    }
    return { isNowLocked: false, remainingSeconds: 0 };
  } catch {
    return { isNowLocked: false, remainingSeconds: 0 };
  }
};

export const resetFailedAttempts = async (): Promise<void> => {
  try {
    await Promise.all([
      deleteSecureItem(ATTEMPTS_KEY),
      deleteSecureItem(LOCKOUT_KEY),
    ]);
  } catch (err) {
    console.warn('Failed to reset failed PIN attempts in secure storage:', err);
  }
};

// ============================================================================
// ACTIVATION ATTEMPTS RATE LIMITING (Protects against rapid brute-forcing)
// ============================================================================
export const checkActivationLockoutStatus = async (): Promise<LockoutStatus> => {
  try {
    const lockedUntilStr = await getSecureItem(ACTIVATION_LOCKOUT_KEY);
    if (!lockedUntilStr) return { isLocked: false, remainingSeconds: 0 };

    const lockedUntil = parseInt(lockedUntilStr, 10);
    const now = Date.now();
    if (!isNaN(lockedUntil) && now < lockedUntil) {
      const diffMs = lockedUntil - now;
      if (diffMs > MAX_LOCKOUT_MS) {
        await deleteSecureItem(ACTIVATION_LOCKOUT_KEY);
        return { isLocked: false, remainingSeconds: 0 };
      }
      const remainingSeconds = Math.min(Math.ceil(diffMs / 1000), 600);
      return { isLocked: true, remainingSeconds };
    }
    await deleteSecureItem(ACTIVATION_LOCKOUT_KEY);
    return { isLocked: false, remainingSeconds: 0 };
  } catch {
    return { isLocked: false, remainingSeconds: 0 };
  }
};

export const recordFailedActivationAttempt = async (): Promise<{ isNowLocked: boolean; remainingSeconds: number }> => {
  try {
    const attemptsStr = await getSecureItem(ACTIVATION_ATTEMPTS_KEY);
    const currentAttempts = (parseInt(attemptsStr || '0', 10) || 0) + 1;
    await setSecureItem(ACTIVATION_ATTEMPTS_KEY, String(currentAttempts));

    if (currentAttempts >= 5) {
      const durationMs = getLockoutDurationMs(currentAttempts);
      const lockUntil = Date.now() + durationMs;
      await setSecureItem(ACTIVATION_LOCKOUT_KEY, String(lockUntil));
      return { isNowLocked: true, remainingSeconds: Math.ceil(durationMs / 1000) };
    }
    return { isNowLocked: false, remainingSeconds: 0 };
  } catch {
    return { isNowLocked: false, remainingSeconds: 0 };
  }
};

export const resetActivationAttempts = async (): Promise<void> => {
  try {
    await Promise.all([
      deleteSecureItem(ACTIVATION_ATTEMPTS_KEY),
      deleteSecureItem(ACTIVATION_LOCKOUT_KEY),
    ]);
  } catch (err) {
    console.warn('Failed to reset activation attempts in secure storage:', err);
  }
};
