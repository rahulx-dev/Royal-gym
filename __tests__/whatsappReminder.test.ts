import { describe, it, expect } from 'vitest';
import { getWhatsAppPhone, getWhatsAppReminderMessage } from '../src/utils/format';

describe('WhatsApp Reminder Message & Phone Formatter', () => {
  it('formats 10-digit Indian phone numbers with 91 prefix for whatsapp', () => {
    expect(getWhatsAppPhone('9876543210')).toBe('919876543210');
    expect(getWhatsAppPhone('+919876543210')).toBe('919876543210');
    expect(getWhatsAppPhone('09876543210')).toBe('919876543210');
  });

  it('handles empty or whitespace phone strings gracefully', () => {
    expect(getWhatsAppPhone('')).toBe('');
    expect(getWhatsAppPhone('   ')).toBe('');
  });

  it('generates standard reminder text with member name and due amount', () => {
    const msg = getWhatsAppReminderMessage('Aman Singh', 1200, 'Royal Gym');
    expect(msg).toContain('Aman Singh');
    expect(msg).toContain('₹1,200');
    expect(msg).toContain('Royal Gym');
  });

  it('substitutes custom template placeholders properly', () => {
    const customTemplate = 'Hello {name}, your pending fees of {amount} for {gym} is due.';
    const msg = getWhatsAppReminderMessage('Rahul Sharma', 800, 'Royal Club', customTemplate);
    expect(msg).toBe('Hello Rahul Sharma, your pending fees of ₹800 for Royal Club is due.');
  });
});
