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
 * Clean phone number helper
 */
export function cleanPhoneNumber(phone: string): string {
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
