import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const STORAGE_PREFIX = 'royal_gym_sec_';

const sanitizeSecureKey = (key: string): string => {
  const cleaned = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${STORAGE_PREFIX}${cleaned}`;
};

let secureAvailableCache: boolean | null = null;

const isSecureStoreAvailable = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;
  if (secureAvailableCache === true) return true;
  try {
    const available = await SecureStore.isAvailableAsync();
    if (available) {
      secureAvailableCache = true;
    }
    return available;
  } catch {
    return false;
  }
};

export const setSecureItem = async (key: string, value: string): Promise<void> => {
  const fullKey = sanitizeSecureKey(key);
  try {
    if (Platform.OS !== 'web') {
      const secureAvailable = await isSecureStoreAvailable();
      if (secureAvailable) {
        try {
          await SecureStore.setItemAsync(fullKey, value);
          await AsyncStorage.removeItem(fullKey).catch(() => {});
          return;
        } catch (secureErr) {
          console.warn(`SecureStore write failed for "${key}", falling back:`, secureErr);
        }
      }
    }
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
      const secureVal = await SecureStore.getItemAsync(fullKey).catch(() => null);
      if (secureVal !== null) return secureVal;
    }
  }
  return await AsyncStorage.getItem(fullKey).catch(() => null);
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
