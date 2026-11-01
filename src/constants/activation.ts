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
const _KEY_MASK = 0x6e;
const _KEY_BYTES = [60, 41, 49, 56, 93, 49, 40, 94, 93, 87, 43, 92, 42, 86, 40, 40, 87, 87, 89, 43, 44, 44, 90, 90, 90, 95, 43, 93, 91, 93, 90, 42, 88, 91, 88, 40, 47, 87, 45, 87, 40, 92, 45, 40, 89, 47, 49, 61, 55, 61, 37, 43, 55];

export const ACTIVATION_SECRET = _KEY_BYTES.map((b) => String.fromCharCode(b ^ _KEY_MASK)).join('');

// Unambiguous Base32 character set (Length 32)
// Omits 0 (zero), O (capital o), 1 (one), I (capital i) to avoid customer confusion.
export const ACTIVATION_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

// Dedicated secure storage keys (isolated from gym data reset)
export const SECURE_ACTIVATION_KEY = 'royal_gym_device_activated_v1';
export const SECURE_DEVICE_UUID_KEY = 'royal_gym_device_install_uuid_v1';
