/**
 * Standard Indian Rupee Currency Formatter
 * Output: ₹1,300 / ₹38,400 / ₹500
 */
export function formatRupees(amount: number): string {
  if (isNaN(amount) || amount === null || amount === undefined) {
    return '₹0';
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

/**
 * Standard Date Formatter
 * Output: "29 Oct 2026" or "05 Aug"
 */
export function formatDate(d: Date = new Date(), includeYear: boolean = true): string {
  const day = String(d.getDate()).padStart(2, '0');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = monthNames[d.getMonth()];
  return includeYear ? `${day} ${month} ${d.getFullYear()}` : `${day} ${month}`;
}

/**
 * Standard Time Formatter
 * Output: "10:30 AM"
 */
export function formatTime(d: Date = new Date()): string {
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12; // '0' becomes '12'
  const hoursStr = String(hours).padStart(2, '0');
  return `${hoursStr}:${minutes} ${ampm}`;
}

/**
 * Clean phone number helper (digits only)
 */
export function cleanPhoneNumber(phone: string): string {
  if (!phone) return '';
  return phone.replace(/[^0-9]/g, '');
}

/**
 * International format for WhatsApp links
 */
export function getWhatsAppPhone(phone: string): string {
  const digits = cleanPhoneNumber(phone);
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/**
 * Validate Indian Phone Number:
 * - Phone is OPTIONAL (empty = valid).
 * - If provided, must be exactly 10 digits and start with 6, 7, 8, or 9.
 */
export function validateIndianPhone(phone: string): {
  isValid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = (phone || '').trim();
  if (!trimmed) {
    return { isValid: true, normalized: '' };
  }

  // Strip non-digits and leading +91 or 0
  let digits = cleanPhoneNumber(trimmed);
  if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (digits.length !== 10) {
    return {
      isValid: false,
      normalized: digits,
      error: 'Phone number must be exactly 10 digits (or leave blank).',
    };
  }

  if (!/^[6-9]/.test(digits)) {
    return {
      isValid: false,
      normalized: digits,
      error: 'Phone number must start with 6, 7, 8, or 9.',
    };
  }

  return { isValid: true, normalized: digits };
}
