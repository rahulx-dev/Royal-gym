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

export const ACTIVATION_SECRET = 'ROYAL_GYM_2025_LUCKY_MASTER_SECRET_KEY_#99';

// Unambiguous Base32 character set (Length 32)
// Omits 0 (zero), O (capital o), 1 (one), I (capital i) to avoid customer confusion.
export const ACTIVATION_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

// Dedicated secure storage keys (isolated from gym data reset)
export const SECURE_ACTIVATION_KEY = 'royal_gym_device_activated_v1';
export const SECURE_DEVICE_UUID_KEY = 'royal_gym_device_install_uuid_v1';
