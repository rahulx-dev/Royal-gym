import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const {
  mockGetInfoAsync,
  mockMakeDirectoryAsync,
  mockCopyAsync,
  mockWriteAsStringAsync,
} = vi.hoisted(() => ({
  mockGetInfoAsync: vi.fn(),
  mockMakeDirectoryAsync: vi.fn(),
  mockCopyAsync: vi.fn(),
  mockWriteAsStringAsync: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image-manipulator', () => ({}));

vi.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///data/user/0/com.royal.gym/files/',
  EncodingType: { Base64: 'base64' },
  getInfoAsync: mockGetInfoAsync,
  makeDirectoryAsync: mockMakeDirectoryAsync,
  copyAsync: mockCopyAsync,
  writeAsStringAsync: mockWriteAsStringAsync,
  readAsStringAsync: vi.fn(),
  deleteAsync: vi.fn(),
}));

import { migrateLegacyAvatarToPersistentFile } from '../src/utils/avatarStorage';

describe('Legacy Temp-Cache Avatar Startup Migration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMakeDirectoryAsync.mockResolvedValue(undefined);
    mockCopyAsync.mockResolvedValue(undefined);
    mockWriteAsStringAsync.mockResolvedValue(undefined);
  });

  it('copies still-existing old-build cache avatar into persistent documentDirectory/avatars/', async () => {
    const legacyCacheUri =
      'file:///data/user/0/com.royal.gym/cache/ImagePicker/member-photo-123.jpg';
    mockGetInfoAsync.mockImplementation(async (uri: string) => ({
      exists: uri === legacyCacheUri || uri.endsWith('avatars/'),
    }));

    const result = await migrateLegacyAvatarToPersistentFile(legacyCacheUri);

    expect(result).toMatch(
      /^file:\/\/\/data\/user\/0\/com\.royal\.gym\/files\/avatars\/avatar_\d+_[a-z0-9]+\.jpg$/
    );
    expect(mockCopyAsync).toHaveBeenCalledTimes(1);
    expect(mockCopyAsync).toHaveBeenCalledWith({
      from: legacyCacheUri,
      to: result,
    });
  });

  it('skips copying when avatar is already stored inside documentDirectory/avatars/', async () => {
    const persistentUri =
      'file:///data/user/0/com.royal.gym/files/avatars/avatar_1700000_abc.jpg';

    const result = await migrateLegacyAvatarToPersistentFile(persistentUri);

    expect(result).toBe(persistentUri);
    expect(mockGetInfoAsync).not.toHaveBeenCalled();
    expect(mockCopyAsync).not.toHaveBeenCalled();
  });

  it('gracefully skips copy when old cache file was already purged by OS before update', async () => {
    const missingCacheUri =
      'file:///data/user/0/com.royal.gym/cache/ImageManipulator/deleted.jpg';
    mockGetInfoAsync.mockResolvedValue({ exists: false });

    const result = await migrateLegacyAvatarToPersistentFile(missingCacheUri);

    expect(result).toBe(missingCacheUri);
    expect(mockCopyAsync).not.toHaveBeenCalled();
  });

  it('writes embedded raster Base64 data URI to avatars/ and rejects unsafe SVG payloads', async () => {
    mockGetInfoAsync.mockResolvedValue({ exists: true });

    const rasterUri = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const migrated = await migrateLegacyAvatarToPersistentFile(rasterUri);

    expect(migrated).toMatch(
      /^file:\/\/\/data\/user\/0\/com\.royal\.gym\/files\/avatars\/avatar_\d+_[a-z0-9]+\.jpg$/
    );
    expect(mockWriteAsStringAsync).toHaveBeenCalledTimes(1);

    const svgUri = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj4=';
    expect(await migrateLegacyAvatarToPersistentFile(svgUri)).toBeUndefined();
  });

  it('GymContext invokes migrateLegacyAvatarToPersistentFile on startup hydration', () => {
    const ctxSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/context/GymContext.tsx'),
      'utf-8'
    );
    expect(ctxSrc).toContain('migrateLegacyAvatarToPersistentFile(');
    expect(ctxSrc).toContain('hasAvatarMigration');
  });
});
