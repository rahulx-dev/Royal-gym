import { describe, it, expect } from 'vitest';
import { formatFullDate, getWhatsAppReceiptUrl } from '../src/utils/format';
import { calculateNextDueDate, resolvePlanDurationMonths, parseFlexibleDate } from '../src/utils/migrations';
import { PaymentReceipt } from '../src/types';

describe('Plan Validity, WhatsApp Receipt & Jio-Style Pack Calculations', () => {
  it('formats full date into DD MMM YYYY deterministically', () => {
    const d = new Date(2026, 0, 1); // 1 Jan 2026
    expect(formatFullDate(d)).toBe('01 Jan 2026');

    const d2 = new Date(2026, 1, 15); // 15 Feb 2026
    expect(formatFullDate(d2)).toBe('15 Feb 2026');

    expect(formatFullDate(new Date(NaN))).toBe('01 Jan 1970');
  });

  it('includes plan validity in WhatsApp receipt URL when validityPeriod is set', () => {
    const receipt: PaymentReceipt = {
      receiptNumber: 'RG-2026-0001',
      date: '01 Jan 2026',
      time: '10:00 AM',
      memberName: 'Vikram Seth',
      phone: '9876543210',
      memberId: 'M-101',
      amount: 500,
      totalFee: 500,
      mode: 'UPI',
      plan: '1 Month Plan',
      periodLabel: 'Jan 2026',
      validityPeriod: '01 Jan 2026 to 01 Feb 2026',
      gymName: 'Royal Gym',
      location: 'Civil Lines, Delhi',
      remainingDue: 0,
      status: 'Completed',
    };

    const waUrl = getWhatsAppReceiptUrl(receipt);
    const decodedMsg = decodeURIComponent(waUrl);

    expect(decodedMsg).toContain('RECEIPT: Royal Gym');
    expect(decodedMsg).toContain('Receipt No: RG-2026-0001');
    expect(decodedMsg).toContain('Validity: 01 Jan 2026 to 01 Feb 2026');
    expect(decodedMsg).toContain('Amount Paid: ₹500');
    expect(decodedMsg).toContain('Remaining Due: ₹0');
  });

  it('handles refunded receipt header and status correctly in WhatsApp receipt', () => {
    const refundedReceipt: PaymentReceipt = {
      receiptNumber: 'RG-2026-0002',
      date: '02 Jan 2026',
      time: '11:30 AM',
      memberName: 'Aman Verma',
      phone: '9876543210',
      memberId: 'M-102',
      amount: 1000,
      totalFee: 1000,
      mode: 'CASH',
      plan: 'Monthly Plan',
      periodLabel: 'Jan 2026',
      validityPeriod: '01 Jan 2026 to 01 Feb 2026',
      gymName: 'Royal Gym',
      location: 'Delhi',
      remainingDue: 1000,
      status: 'Refunded',
    };

    const waUrl = getWhatsAppReceiptUrl(refundedReceipt);
    const decodedMsg = decodeURIComponent(waUrl);

    expect(decodedMsg).toContain('*[REFUNDED / REVERSED RECEIPT]*');
    expect(decodedMsg).toContain('Status: REFUNDED / CANCELLED');
    expect(decodedMsg).toContain('Amount Refunded: ₹1,000');
  });

  it('calculates next cycle for advance queued upcoming pack correctly', () => {
    const currentEndStr = '2026-02-01';
    const durationMonths = resolvePlanDurationMonths('Monthly Plan');
    expect(durationMonths).toBe(1);

    const upcomingEndStr = calculateNextDueDate(currentEndStr, durationMonths);
    expect(upcomingEndStr).toBe('2026-03-01');

    const upcomingStartParsed = parseFlexibleDate(currentEndStr);
    const upcomingEndParsed = parseFlexibleDate(upcomingEndStr);

    expect(formatFullDate(upcomingStartParsed)).toBe('01 Feb 2026');
    expect(formatFullDate(upcomingEndParsed)).toBe('01 Mar 2026');
  });

  it('calculates quarterly plan advance queue correctly (3 months)', () => {
    const currentEndStr = '2026-04-01';
    const durationMonths = resolvePlanDurationMonths('Quarterly Plan');
    expect(durationMonths).toBe(3);

    const upcomingEndStr = calculateNextDueDate(currentEndStr, durationMonths);
    expect(upcomingEndStr).toBe('2026-07-01');
  });
});
