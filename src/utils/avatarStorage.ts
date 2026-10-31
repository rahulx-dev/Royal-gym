import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { Alert, Platform } from 'react-native';

const AVATAR_DIR = `${FileSystem.documentDirectory || ''}avatars/`;

/**
 * Ensures the local persistent `avatars/` directory exists inside FileSystem.documentDirectory.
 */
async function ensureAvatarDirExists(): Promise<void> {
  if (Platform.OS === 'web' || !FileSystem.documentDirectory) return;
  const dirInfo = await FileSystem.getInfoAsync(AVATAR_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(AVATAR_DIR, { intermediates: true });
  }
}

/**
 * Center-crops and resizes any image to max 400x400 square, compresses to JPEG 0.7 (~30KB-45KB),
 * and saves it persistently in `FileSystem.documentDirectory + 'avatars/'`.
 */
export async function compressAndSaveAvatar(
  sourceUri: string,
  width?: number,
  height?: number
): Promise<string> {
  const actions: ImageManipulator.Action[] = [];

  // If dimensions are known and non-square, center-crop to square first
  if (width && height && width !== height) {
    const size = Math.min(width, height);
    const originX = Math.floor((width - size) / 2);
    const originY = Math.floor((height - size) / 2);
    actions.push({
      crop: {
        originX,
        originY,
        width: size,
        height: size,
      },
    });
  }

  // Resize to 400x400 square
  actions.push({
    resize: {
      width: 400,
      height: 400,
    },
  });

  const manipulated = await ImageManipulator.manipulateAsync(
    sourceUri,
    actions,
    {
      compress: 0.7,
      format: ImageManipulator.SaveFormat.JPEG,
    }
  );

  if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
    return manipulated.uri;
  }

  await ensureAvatarDirExists();
  const filename = `avatar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
  const destUri = `${AVATAR_DIR}${filename}`;

  await FileSystem.copyAsync({
    from: manipulated.uri,
    to: destUri,
  });

  return destUri;
}

/**
 * Reads a local compressed 400x400 JPEG file (~30KB) and returns a compact
 * `data:image/jpeg;base64,...` data URI so it can be stored directly inside
 * a free Cloud Firestore document without needing paid Firebase Storage!
 */
export async function readAvatarAsBase64DataUri(localUri?: string | null): Promise<string | null> {
  if (!localUri) return null;
  if (localUri.startsWith('data:image/')) {
    return localUri;
  }
  if (localUri.startsWith('http://') || localUri.startsWith('https://')) {
    return localUri;
  }

  try {
    if (Platform.OS !== 'web' && FileSystem.documentDirectory) {
      const base64 = await FileSystem.readAsStringAsync(localUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (base64) {
        return `data:image/jpeg;base64,${base64}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Launches the device camera, crops to 1:1 square, compresses to 400x400 @ 0.7 JPEG,
 * and returns the local documentDirectory URI.
 */
export async function pickAvatarFromCamera(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Camera Permission Required',
      'Please allow camera access in Settings to take member photos.'
    );
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.85,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  return await compressAndSaveAvatar(asset.uri, asset.width, asset.height);
}

/**
 * Launches the device photo library, crops to 1:1 square, compresses to 400x400 @ 0.7 JPEG,
 * and returns the local documentDirectory URI.
 */
export async function pickAvatarFromGallery(): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Gallery Permission Required',
      'Please allow photo library access in Settings to select a member photo.'
    );
    return null;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.85,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  return await compressAndSaveAvatar(asset.uri, asset.width, asset.height);
}

/**
 * Deletes a previously stored local avatar file when replaced or removed.
 */
export async function deleteLocalAvatarFile(uri?: string | null): Promise<void> {
  if (!uri || Platform.OS === 'web' || !FileSystem.documentDirectory) return;
  if (uri.startsWith(AVATAR_DIR)) {
    try {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}