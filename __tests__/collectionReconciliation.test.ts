import { expect, it } from 'vitest';
import { buildLedgerCsvContent, buildPaymentTabSummary, calculateFinancialStats, isCollection } from '../src/utils/stats';
import type { PaymentTransaction } from '../src/types';

it('excludes pending, refunded and advance-credit transactions from all cash totals', () => {
  const payments = [
    { amount: 250, mode: 'CASH', status: 'Completed' },
    { amount: 50, mode: 'UPI', status: 'Completed' },
    { amount: 100, mode: 'UPI', status: 'Pending' },
    { amount: 100, mode: 'CASH', status: 'Refunded' },
    { amount: 500, mode: 'CASH', status: 'Completed', subMode: 'Advance Credit' },
  ] as PaymentTransaction[];
  const tab = buildPaymentTabSummary(payments);
  expect(tab.upiTotal + tab.cashTotal).toBe(300);
  expect(calculateFinancialStats([], payments).totalCollected).toBe(300);
  expect(payments.filter(p => isCollection(p)).reduce((n,p) => n + p.amount, 0)).toBe(300);
  const csv = buildLedgerCsvContent(payments);
  expect(csv.split('\n').slice(1).map(row => Number(row.split(',')[3]))).toEqual([250,50,0,0,0]);
  expect(csv).toContain('Pending');
});
