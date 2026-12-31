import * as Clipboard from 'expo-clipboard';

// Expo can report an unsuccessful web copy as false or reject the write.
export async function copyText(text: string): Promise<boolean> {
  try {
    return await Clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}
