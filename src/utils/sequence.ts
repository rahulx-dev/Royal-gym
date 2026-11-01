/**
 * Sequence & Monotonic ID Utilities
 * Ensures atomic, collision-free member IDs and receipt numbers
 * across local storage, cloud sync, and backup restore.
 */

export const extractTrailingNumber = (str?: string): number => {
  if (!str) return 0;
  const match = str.match(/\d+$/);
  if (!match) return 0;
  const num = parseInt(match[0], 10);
  return isNaN(num) ? 0 : num;
};

export const computeSafeReceiptSeq = (
  baseSeq: number,
  payments: { receiptNumber?: string }[]
): number => {
  let maxNum = 0;
  for (const p of payments) {
    const num = extractTrailingNumber(p?.receiptNumber);
    if (num > maxNum) maxNum = num;
  }
  return Math.max(baseSeq || 0, maxNum + 1, 1001);
};

export const computeSafeMemberSeq = (
  baseSeq: number,
  members: { id?: string }[]
): number => {
  let maxNum = 0;
  for (const m of members) {
    const num = extractTrailingNumber(m?.id);
    if (num > maxNum) maxNum = num;
  }
  return Math.max(baseSeq || 0, maxNum + 1, 101);
};
