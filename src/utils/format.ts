import { PaymentReceipt } from '../types';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const LONG_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const MAX_MONEY_AMOUNT = 10_000_000; // ₹1 Crore safety ceiling against NaN / Infinity / freeze

// Strip separators only after matching a single amount in Indian or western grouping.
function normalizeAmountText(raw: string): string | null {
  const value = raw.trim().replace(/^₹\s*/, '');
  if (!/^(?:\d*|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d*)?$/.test(value)) {
    return null;
  }
  return value.replace(/,/g, '');
}

/**
 * Sanitizes live text input for rupee amounts: keeps digits, at most one decimal dot,
 * and up to 2 decimal digits so pasted decimals like "500.50" never inflate to 50050.
 */
export function sanitizeMoneyInputText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  // Keep malformed pasted amounts visible so validation cannot charge a different sum.
  if (/[-−–—()＋+]|\d\s*[eE]\s*\d|\..*\./.test(raw)) return raw;
  const value = normalizeAmountText(raw.replace(/^[a-zA-Z\s]+/, ''));
  if (value === null) return raw;
  const [whole, fraction] = value.split('.');
  if (fraction === undefined) return whole;
  return (whole || '0') + '.' + fraction.slice(0, 2);
}

/**
 * Parses a rupee amount safely from string or number input.
 * Rejects NaN, Infinity, negative numbers, and amounts above MAX_MONEY_AMOUNT.
 * Explicitly rounds decimal strings ("500.50" -> 501) to whole rupees and treats
 * a trailing dot ("500.", still being typed) as the whole-rupee value 500.
 */
export function parseMoneyInput(
  raw: string | number | null | undefined,
  options?: { allowZero?: boolean; maxAmount?: number }
): number | null {
  const allowZero = options?.allowZero ?? false;
  const maxAmount = options?.maxAmount ?? MAX_MONEY_AMOUNT;

  let num: number;
  if (typeof raw === 'number') {
    num = raw;
  } else if (typeof raw === 'string') {
    const trimmed = normalizeAmountText(raw);
    if (!trimmed || !/^\d+(?:\.\d*)?$/.test(trimmed)) return null;
    num = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(num) || num < 0) return null;
  const rounded = Math.round(num);
  if (rounded > maxAmount) return null;
  if (!allowZero && rounded <= 0) return null;
  return rounded;
}

export function parseSetupFee(raw: string, kind: 'monthly' | 'admission'): number | null {
  if (!raw.trim()) return kind === 'monthly' ? 500 : 300;
  return parseMoneyInput(raw, { allowZero: true });
}

export function formatRupees(amount: number): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '₹0';
  return `₹${amount.toLocaleString('en-IN')}`;
}

/**
 * Deterministic Hermes-safe full date formatter ("01 Nov 2026").
 */
export function formatFullDate(d: Date = new Date()): string {
  if (isNaN(d.getTime())) return '01 Jan 1970';
  const day = d.getDate().toString().padStart(2, '0');
  const month = SHORT_MONTHS[d.getMonth()] || 'Jan';
  return `${day} ${month} ${d.getFullYear()}`;
}

/**
 * Deterministic Hermes-safe date formatter ("01 Nov").
 * Avoids Date.prototype.toLocaleString options bugs on stripped Android ICU builds.
 */
export function formatDate(d: Date = new Date()): string {
  if (isNaN(d.getTime())) return '01 Jan';
  const day = d.getDate().toString().padStart(2, '0');
  const month = SHORT_MONTHS[d.getMonth()] || 'Jan';
  return `${day} ${month}`;
}

/**
 * Deterministic Hermes-safe full month + year formatter ("November 2026").
 */
export function formatMonthYearPeriod(d: Date = new Date()): string {
  if (isNaN(d.getTime())) return 'January 1970';
  return `${LONG_MONTHS[d.getMonth()] || 'January'} ${d.getFullYear()}`;
}

/**
 * Deterministic Hermes-safe short month + year formatter ("Nov 2026").
 */
export function formatShortMonthYear(d: Date = new Date()): string {
  if (isNaN(d.getTime())) return 'Jan 1970';
  return `${SHORT_MONTHS[d.getMonth()] || 'Jan'} ${d.getFullYear()}`;
}

export function toLocalISODate(d: Date = new Date()): string {
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let idCounter = 0;
export function generateUniqueId(prefix: string): string {
  idCounter = (idCounter + 1) % 100000;
  const ts = Date.now();
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${ts}-${idCounter}-${rand}`;
}

export function formatTime(d: Date = new Date()): string {
  let hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  return `${hours}:${minutes} ${ampm}`;
}

export function cleanPhoneNumber(phone?: string | null): string {
  return String(phone ?? '').replace(/[^\d]/g, '');
}

/**
 * Normalizes Indian phone numbers to canonical 10-digit mobile number:
 * - Strips leading +91 or 91 country code (12 digits -> 10 digits)
 * - Strips leading 0 trunk prefix (11 digits -> 10 digits)
 * - Returns clean 10-digit number if valid format
 */
export function getStandardIndian10Digit(phone?: string | null): string {
  const digits = cleanPhoneNumber(phone);
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length === 10) {
    return digits;
  }
  return digits;
}

/**
 * Validates Indian Mobile Number:
 * - Optional (empty string is valid)
 * - Accepts 10-digit numbers, +91/91 prefixed, or 0 prefixed
 * - Core 10-digit number must start with 6, 7, 8, or 9
 */
export function isValidIndianPhone(phone?: string | null): boolean {
  const trimmed = String(phone ?? '').trim();
  if (!trimmed) return true; // Optional
  const standard10 = getStandardIndian10Digit(trimmed);
  if (!standard10) return false;
  return /^[6-9]\d{9}$/.test(standard10);
}

export function getWhatsAppPhone(rawPhone?: string | null): string {
  const digits = cleanPhoneNumber(rawPhone);
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  const last10 = digits.slice(-10);
  if (last10.length === 10 && /^[6-9]\d{9}$/.test(last10)) return `91${last10}`;
  return digits;
}

export function generateReceiptNumber(seq: number, gymInitials: string = 'RG'): string {
  const year = new Date().getFullYear();
  return `${gymInitials}-${year}-${seq.toString().padStart(4, '0')}`;
}

export function getGymInitials(gymName?: string | null): string {
  if (typeof gymName !== 'string' || !gymName.trim()) return 'RG';
  const words = gymName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
}

export function getWhatsAppReminderMessage(
  memberName: string,
  amount: number,
  gymName: string = 'Royal Gym',
  template?: string
): string {
  if (template) {
    const formattedAmount = formatRupees(amount);
    return template
      .replace(/{name}/g, () => memberName)
      .replace(/{amount}/g, () => formattedAmount)
      .replace(/{gym}/g, () => gymName);
  }
  return `Hello ${memberName}, this is a gentle reminder from ${gymName} regarding your pending membership fee of ${formatRupees(
    amount
  )}. Kindly clear it via UPI or cash at the desk. Thank you!`;
}

export function buildWhatsAppReceiptMessage(receipt: PaymentReceipt): string {
  const isRefunded = receipt.status === 'Refunded';
  const header = isRefunded ? '*[REFUNDED / REVERSED RECEIPT]*\n' : '';
  const typeLine = receipt.purposeLabel ? `Type: ${receipt.purposeLabel}\n` : '';
  const validityLine = receipt.validityPeriod ? `Validity: ${receipt.validityPeriod}\n` : '';
  const breakdownText =
    receipt.breakdownLines && receipt.breakdownLines.length > 0
      ? `-----------------------------\n${receipt.breakdownLines
          .map((l) => `${l.label}: ${l.value}`)
          .join('\n')}\n`
      : '';
  const advanceLine =
    receipt.advanceBalance && receipt.advanceBalance > 0
      ? `Advance Credit Available: ${formatRupees(receipt.advanceBalance)}\n`
      : '';
  return `${header}*RECEIPT: ${receipt.gymName}*
-----------------------------
Receipt No: ${receipt.receiptNumber}
Status: ${isRefunded ? 'REFUNDED / CANCELLED' : 'COMPLETED'}
${typeLine}Date: ${receipt.date}${receipt.time ? ` • ${receipt.time}` : ''}
Member: ${receipt.memberName} (ID: ${receipt.memberId})
Plan: ${receipt.plan}
${validityLine}${breakdownText}Amount ${isRefunded ? 'Refunded' : 'Paid'}: ${formatRupees(receipt.amount)} (${receipt.mode})
Remaining Due: ${formatRupees(receipt.remainingDue)}
${advanceLine}Location: ${receipt.location}
-----------------------------
${isRefunded ? 'This transaction was cancelled and refunded.' : `Thank you for training with ${receipt.gymName || 'our Gym'}!`}`;
}

export function getWhatsAppReceiptDeepLink(receipt: PaymentReceipt): string {
  const phone = getWhatsAppPhone(receipt.phone);
  const msg = buildWhatsAppReceiptMessage(receipt);
  return phone
    ? `whatsapp://send?phone=${phone}&text=${encodeURIComponent(msg)}`
    : `whatsapp://send?text=${encodeURIComponent(msg)}`;
}

export function getWhatsAppReceiptUrl(receipt: PaymentReceipt): string {
  const phone = getWhatsAppPhone(receipt.phone);
  const msg = buildWhatsAppReceiptMessage(receipt);
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

/**
 * Escapes CSV cell values per RFC 4180 and neutralizes spreadsheet formula
 * injection (leading `=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, or whitespace before them).
 */
export function escapeCsvCell(val: string | number | undefined): string {
  const raw = String(val ?? '').replace(/"/g, '""');
  const safe = /^(?:[\s\t\r\n]*[=+\-@]|[\t\r\n])/.test(raw) ? `'${raw}` : raw;
  return `"${safe}"`;
}

export const MAX_AVATAR_BASE64_LENGTH = 2_800_000; // ~2 MB decoded image cap

export const SAFE_RASTER_DATA_URI_REGEX =
  /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i;

/**
 * Validates and sanitizes an avatar URI so unsafe schemes (e.g. `javascript:`,
 * `data:image/svg+xml`), remote fetches (`http(s):`), oversized base64 blobs,
 * and path traversal (`..`) are rejected when loading or restoring JSON backups.
 */
export function sanitizeAvatarUri(uri?: string | null): string | undefined {
  if (!uri || typeof uri !== 'string') return undefined;
  const trimmed = uri.trim();
  if (!trimmed) return undefined;
  const dataMatch = trimmed.match(SAFE_RASTER_DATA_URI_REGEX);
  if (dataMatch) {
    const cleanB64 = dataMatch[1].replace(/\s+/g, '');
    if (!cleanB64 || cleanB64.length > MAX_AVATAR_BASE64_LENGTH) return undefined;
    const prefix = trimmed.slice(0, trimmed.indexOf(',') + 1).toLowerCase();
    return `${prefix}${cleanB64}`;
  }
  if (/^(?:file|content|ph|assets-library):\/\//i.test(trimmed)) {
    let decoded = trimmed;
    try {
      decoded = decodeURIComponent(trimmed);
    } catch {
      return undefined;
    }
    if (trimmed.includes('..') || decoded.includes('..')) return undefined;
    return trimmed;
  }
  return undefined;
}
