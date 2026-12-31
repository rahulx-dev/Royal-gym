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
it.each(['500 200', '500/200', '500₹200', '500 and 200', '500,20', '50,00,00', '500\n200'])(
  'rejects ambiguous amounts instead of merging digits in %s', raw => {
    expect(parseMoneyInput(sanitizeMoneyInputText(raw))).toBeNull();
    expect(parseMoneyInput(raw)).toBeNull();
  }
);
it.each(['₹ 1,23,456.50', '123,456.50', ' 123456.50 '])('keeps valid grouped amounts %s', raw => {
  expect(parseMoneyInput(raw)).toBe(123457);
  expect(parseMoneyInput(sanitizeMoneyInputText(raw))).toBe(123457);
});
