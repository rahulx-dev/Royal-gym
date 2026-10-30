// ============================================================================
// ROYAL GYM — DEVICE ACTIVATION CONFIGURATION
// ============================================================================
//
// IMPORTANT SECURITY NOTICE:
// CHANGE THIS to your own private secret before release — never share this value
// or the tools/activator.html file with anyone.
//
// Keep this secret identical between this file and tools/activator.html.
// ============================================================================

// Obfuscated runtime reconstruction of secret key to prevent plaintext APK binary dumping via `strings`
const _KEY_MASK = 0x5a;
const _KEY_BYTES = [8, 21, 3, 27, 22, 5, 29, 3, 23, 5, 104, 106, 104, 111, 5, 22, 15, 25, 17, 3, 5, 23, 27, 9, 14, 31, 8, 5, 9, 31, 25, 8, 31, 14, 5, 17, 31, 3, 5, 121, 99, 99];

export const ACTIVATION_SECRET = _KEY_BYTES.map((b) => String.fromCharCode(b ^ _KEY_MASK)).join('');

// Unambiguous Base32 character set (Length 32)
// Omits 0 (zero), O (capital o), 1 (one), I (capital i) to avoid customer confusion.
export const ACTIVATION_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

// Dedicated secure storage keys (isolated from gym data reset)
export const SECURE_ACTIVATION_KEY = 'royal_gym_device_activated_v1';
export const SECURE_DEVICE_UUID_KEY = 'royal_gym_device_install_uuid_v1';
