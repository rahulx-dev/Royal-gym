import { describe, it, expect } from 'vitest';
import {
  extractTrailingNumber,
  computeSafeReceiptSeq,
  computeSafeMemberSeq,
} from '../src/utils/sequence';
import { generateReceiptNumber } from '../src/utils/format';

describe('Sequence & Collision Avoidance — sequence.ts', () => {
  it('extracts trailing digits from various receipt and member ID formats', () => {
    expect(extractTrailingNumber('RG-2026-1001')).toBe(1001);
    expect(extractTrailingNumber('RG-1045')).toBe(1045);
    expect(extractTrailingNumber('M-101')).toBe(101);
    expect(extractTrailingNumber('M-099')).toBe(99);
    expect(extractTrailingNumber('INVALID')).toBe(0);
    expect(extractTrailingNumber('')).toBe(0);
    expect(extractTrailingNumber(undefined)).toBe(0);
  });

  it('generates standard receipt number in RG-YYYY-XXXX format', () => {
    const year = new Date().getFullYear();
    const receipt = generateReceiptNumber(1001, 'RG');
    expect(receipt).toBe(`RG-${year}-1001`);
  });

  it('guarantees safeReceiptSeq is higher than any existing receipt', () => {
    const existingPayments = [
      { receiptNumber: 'RG-2026-1001' },
      { receiptNumber: 'RG-2026-1005' },
      { receiptNumber: 'RG-2026-1049' },
    ];

    // Current sequence was only 1010
    const safeSeq = computeSafeReceiptSeq(1010, existingPayments);
    expect(safeSeq).toBe(1050); // Must be at least max + 1
  });

  it('guarantees safeMemberSeq is higher than any existing member ID', () => {
    const existingMembers = [
      { id: 'M-101' },
      { id: 'M-155' },
      { id: 'M-120' },
    ];

    // Current sequence was only 105
    const safeSeq = computeSafeMemberSeq(105, existingMembers);
    expect(safeSeq).toBe(156); // Must be at least 155 + 1
  });

  it('enforces minimum sequence floor of 1001 for receipts and 101 for members', () => {
    expect(computeSafeReceiptSeq(0, [])).toBe(1001);
    expect(computeSafeReceiptSeq(500, [])).toBe(1001);

    expect(computeSafeMemberSeq(0, [])).toBe(101);
    expect(computeSafeMemberSeq(50, [])).toBe(101);
  });

  it('handles empty or malformed payment arrays without crashing', () => {
    expect(computeSafeReceiptSeq(1020, [{}, { receiptNumber: 'bad' }])).toBe(1020);
    expect(computeSafeMemberSeq(150, [{}, { id: '' }])).toBe(150);
  });
});
