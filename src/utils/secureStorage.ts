import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const STORAGE_PREFIX = '@royal_gym_sec_';
const LOCKOUT_KEY = '@royal_gym_lockout_v1';
const ATTEMPTS_KEY = '@royal_gym_failed_attempts_v1';
const MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30 * 1000; // 30 seconds

// Safe check for SecureStore availability (Web / non-native fallback)
const isSecureStoreAvailable = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
};

// Simple fast SHA-256-like hashing for local PIN protection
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
  const fullKey = `${STORAGE_PREFIX}${key}`;
  if (Platform.OS !== 'web') {
    const secureAvailable = await isSecureStoreAvailable();
    if (!secureAvailable) {
      throw new Error('Hardware SecureStore is unavailable on this device.');
    }
    await SecureStore.setItemAsync(fullKey, value);
    return;
  }
  // Web fallback only
  await AsyncStorage.setItem(fullKey, value);
};

export const getSecureItem = async (key: string): Promise<string | null> => {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  if (Platform.OS !== 'web') {
    const secureAvailable = await isSecureStoreAvailable();
    if (!secureAvailable) {
      return null;
    }
    return await SecureStore.getItemAsync(fullKey);
  }
  // Web fallback only
  return await AsyncStorage.getItem(fullKey);
};

export const deleteSecureItem = async (key: string): Promise<void> => {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  if (Platform.OS !== 'web') {
    const secureAvailable = await isSecureStoreAvailable();
    if (secureAvailable) {
      await SecureStore.deleteItemAsync(fullKey).catch(() => {});
    }
    return;
  }
  await AsyncStorage.removeItem(fullKey);
};

export interface LockoutStatus {
  isLocked: boolean;
  remainingSeconds: number;
}

export const checkLockoutStatus = async (): Promise<LockoutStatus> => {
  try {
    const lockedUntilStr = await AsyncStorage.getItem(LOCKOUT_KEY);
    if (!lockedUntilStr) return { isLocked: false, remainingSeconds: 0 };

    const lockedUntil = parseInt(lockedUntilStr, 10);
    const now = Date.now();
    if (now < lockedUntil) {
      const remainingSeconds = Math.ceil((lockedUntil - now) / 1000);
      return { isLocked: true, remainingSeconds };
    }
    // Lockout expired: clear it
    await AsyncStorage.removeItem(LOCKOUT_KEY);
    await AsyncStorage.removeItem(ATTEMPTS_KEY);
    return { isLocked: false, remainingSeconds: 0 };
  } catch {
    return { isLocked: false, remainingSeconds: 0 };
  }
};

export const recordFailedAttempt = async (): Promise<{ isNowLocked: boolean; remainingSeconds: number }> => {
  try {
    const attemptsStr = await AsyncStorage.getItem(ATTEMPTS_KEY);
    const currentAttempts = (parseInt(attemptsStr || '0', 10) || 0) + 1;
    await AsyncStorage.setItem(ATTEMPTS_KEY, String(currentAttempts));

    if (currentAttempts >= MAX_ATTEMPTS) {
      const lockUntil = Date.now() + LOCKOUT_DURATION_MS;
      await AsyncStorage.setItem(LOCKOUT_KEY, String(lockUntil));
      return { isNowLocked: true, remainingSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000) };
    }
    return { isNowLocked: false, remainingSeconds: 0 };
  } catch {
    return { isNowLocked: false, remainingSeconds: 0 };
  }
};

export const resetFailedAttempts = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(ATTEMPTS_KEY);
    await AsyncStorage.removeItem(LOCKOUT_KEY);
  } catch {
    // Ignore error
  }
};
