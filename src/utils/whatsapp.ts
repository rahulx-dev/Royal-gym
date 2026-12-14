import { Linking, Platform } from 'react-native';
import { getWhatsAppPhone } from './format';

/**
 * Opens WhatsApp directly with pre-filled text without requiring an HTTPS browser
 * redirect on mobile devices, so offline users are taken directly to WhatsApp's
 * chat/composer screen with the message populated in the input box.
 */
export async function openWhatsAppChat(
  rawPhone: string,
  message: string
): Promise<'opened' | 'opened_picker' | 'failed'> {
  const waPhone = getWhatsAppPhone(rawPhone);
  const encodedMsg = encodeURIComponent(message);

  if (Platform.OS === 'web') {
    const webUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodedMsg}`
      : `https://wa.me/?text=${encodedMsg}`;
    try {
      await Linking.openURL(webUrl);
      return 'opened';
    } catch {
      return 'failed';
    }
  }

  if (waPhone) {
    const directUrl = `whatsapp://send?phone=${waPhone}&text=${encodedMsg}`;
    try {
      await Linking.openURL(directUrl);
      return 'opened';
    } catch {
      // Fall through to generic whatsapp://send?text= intent
    }
  }

  const pickerUrl = `whatsapp://send?text=${encodedMsg}`;
  try {
    await Linking.openURL(pickerUrl);
    return 'opened_picker';
  } catch {
    return 'failed';
  }
}

/**
 * Opens the native phone dialer directly with sanitized digits.
 */
export async function openPhoneDialer(rawPhone: string): Promise<boolean> {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 7) return false;
  const dialNumber = digits.length === 10 ? `+91${digits}` : `+${digits}`;
  try {
    await Linking.openURL(`tel:${dialNumber}`);
    return true;
  } catch {
    return false;
  }
}
