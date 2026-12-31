import { beforeEach, expect, it, vi } from 'vitest';
import { SECURE_DEVICE_UUID_KEY } from '../src/constants/activation';

const storage = vi.hoisted(() => ({
  getItem: vi.fn(), setItem: vi.fn(), getItemAsync: vi.fn(), setItemAsync: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-application', () => ({ getAndroidId: () => null }));
vi.mock('expo-secure-store', () => ({ ...storage, isAvailableAsync: async () => true }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  storage.getItem.mockResolvedValue(null);
  storage.getItemAsync.mockResolvedValue(null);
});

it.each(['getItem', 'getItemAsync'] as const)('does not replace an install ID after %s fails', async read => {
  const { getDeviceRawId } = await import('../src/utils/activation');
  storage[read].mockRejectedValueOnce(new Error('storage interrupted'));
  await expect(getDeviceRawId()).rejects.toThrow();
  expect(storage.setItemAsync).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
  storage[read].mockResolvedValueOnce('existing-id');
  expect(await getDeviceRawId()).toBe('existing-id');
});

it('can use a saved fallback ID while secure storage is unavailable', async () => {
  const { getDeviceRawId } = await import('../src/utils/activation');
  storage.getItemAsync.mockRejectedValueOnce(new Error('locked'));
  storage.getItem.mockResolvedValueOnce('saved-id');
  expect(await getDeviceRawId()).toBe('saved-id');
  expect(storage.getItem).toHaveBeenCalledWith(SECURE_DEVICE_UUID_KEY);
  expect(storage.setItemAsync).not.toHaveBeenCalled();
});
