// ============================================================================
// ROYAL GYM — OFFLINE DEVICE ACTIVATION CONFIGURATION
// ============================================================================

// Obfuscated runtime secret key (XOR mask) to prevent plaintext binary extraction.
// Rotated after the old generator tool leaked the previous secret.
const _KEY_MASK = 0x6e;
const _KEY_BYTES = [
  38, 56, 87, 42, 90, 43, 35, 40, 63, 41, 44, 90, 55, 57, 32, 36, 56, 55, 93,
  57, 62, 41, 47, 54, 91, 89, 87, 56, 35, 93, 38, 61, 42, 93, 42, 40, 45, 56,
  88, 60, 56, 35, 89, 86, 44, 35, 36, 36,
];

export const ACTIVATION_SECRET = _KEY_BYTES.map((b) =>
  String.fromCharCode(b ^ _KEY_MASK)
).join('');

// Previous secret. ONLY used to recognise already-activated devices and upgrade
// their stored token. It is never accepted for new activation codes.
const _LEGACY_KEY_BYTES = [
  60, 41, 49, 56, 93, 49, 40, 94, 93, 87, 43, 92, 42, 86, 40, 40, 87, 87, 89,
  43, 44, 44, 90, 90, 90, 95, 43, 93, 91, 93, 90, 42, 88, 91, 88, 40, 47, 87,
  45, 87, 40, 92, 45, 40, 89, 47, 49, 61, 55, 61, 37, 43, 55,
];

export const LEGACY_ACTIVATION_SECRET = _LEGACY_KEY_BYTES.map((b) =>
  String.fromCharCode(b ^ _KEY_MASK)
).join('');

// Unambiguous Base32 character set (Length 32)
// Omits 0, O, 1, I to avoid human transcription errors
export const ACTIVATION_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

// Isolated storage keys
export const SECURE_ACTIVATION_KEY = 'royal_gym_device_activated_v1';
export const SECURE_DEVICE_UUID_KEY = 'royal_gym_device_install_uuid_v1';

// Cryptographically hashed Emergency Master Key (SHA-256)
// Rotated after the previous key leaked. The new plaintext key is kept outside git.
export const MASTER_ACTIVATION_KEY_HASH =
  'f51aa3632f47fa2c97f67e9dcb27ee6e9ea741e523386470e7d2a50339df358c';

// Previous master key hash. ONLY accepted as an already-stored device token so
// devices activated before rotation keep access and get migrated. Never
// accepted as newly entered activation input.
export const LEGACY_MASTER_ACTIVATION_KEY_HASH =
  'ac10b83e048a33d581fce00e05d96d7f76dd30809f6262d17db9784d49199b36';
