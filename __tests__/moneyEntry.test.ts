import { expect, it } from 'vitest';
import { parseMoneyInput, sanitizeMoneyInputText, parseSetupFee } from '../src/utils/format';

it('applies the setup defaults only to blank fees and honors explicit free admission', () => {
  expect(parseSetupFee('', 'monthly')).toBe(500);
  expect(parseSetupFee('  ', 'admission')).toBe(300);
  expect(parseSetupFee('0', 'admission')).toBe(0);
  expect(parseSetupFee('-5', 'admission')).toBeNull();
});
it.each(['-500', '−500', '₹-5', '1e6', '1.2.3', '(300)', '1-2'])('never turns %s into a valid positive payment', input => {
  expect(parseMoneyInput(sanitizeMoneyInputText(input), { allowZero: true })).toBeNull();
});
it('keeps the en-IN number format, trailing decimal and whole-rupee rounding', () => {
  expect(parseMoneyInput(sanitizeMoneyInputText('₹1,00,000.50'))).toBe(100001);
  expect(parseMoneyInput(sanitizeMoneyInputText('500.'))).toBe(500);
});
