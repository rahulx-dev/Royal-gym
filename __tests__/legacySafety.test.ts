import { expect, it } from 'vitest';
import { migrateToV3 } from '../src/utils/migrations';
import { parsePaymentDate } from '../src/utils/billing';

it('preserves valid rows alongside malformed legacy history and payment labels', () => {
  const result = migrateToV3({
    members: [{ id: 'M', plan: 'old', history: [null, { details: {}, amount: '35', monthYear: 9 }] }],
    payments: [{ id: 'T', amount: 35, periodLabel: {}, dateStr: '22 Nov', planName: 42 }],
    settings: { plans: [null, { name: 3 }] },
  } as any);
  expect(result.members[0].history[0].details.toUpperCase()).toBe('');
  expect(result.members[0].history[0].amount).toBe(35);
  expect(parsePaymentDate(result.payments[0]).confidence).toBe('unknown');
  expect(result.payments[0].amount).toBe(35);
});

it('never assigns an existing member or transaction ID to a legacy record missing its ID', () => {
  const result = migrateToV3({
    members: [{ fullName: 'A' }, { id: 'MEM-1', fullName: 'B' }],
    payments: [{ amount: 5 }, { id: 'PAY-1', receiptNumber: 'RG-1', amount: 6 }],
  } as any);
  for (const ids of [result.members.map(m => m.id), result.payments.map(p => p.id), result.payments.map(p => p.receiptNumber)]) {
    expect(new Set(ids).size).toBe(2);
  }
});
