import { Linking, Platform } from 'react-native';
import { getStandardIndian10Digit, getWhatsAppPhone } from './format';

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
 * Normalizes a phone number into a dialable `+91` Indian number.
 * Handles plain 10-digit numbers, `0` trunk-prefixed numbers (11 digits) and
 * `+91`/`91` country-code numbers (12 digits). Returns '' for invalid input.
 */
export function normalizeDialNumber(rawPhone: string): string {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  const standard10 = getStandardIndian10Digit(digits);
  return standard10.length === 10 ? `+91${standard10}` : `+${digits}`;
}

/**
 * Opens the native phone dialer directly with sanitized digits.
 */
export async function openPhoneDialer(rawPhone: string): Promise<boolean> {
  const dialNumber = normalizeDialNumber(rawPhone);
  if (!dialNumber) return false;
  try {
    await Linking.openURL(`tel:${dialNumber}`);
    return true;
  } catch {
    return false;
  }
}
