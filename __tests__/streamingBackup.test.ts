import { describe, it, expect, vi } from 'vitest';

vi.mock('expo-file-system', () => ({
  File: class {},
  FileMode: { ReadOnly: 'r', WriteOnly: 'w', Truncate: 'wt', Append: 'wa', ReadWrite: 'rw' },
}));

import {
  encodeUtf8,
  Utf8StreamDecoder,
  StreamingBackupScanner,
} from '../src/utils/streamingBackup';
import {
  normalizeBackupPayload,
  parseBackupJsonSafely,
  mapInBatches,
  formatBytesLabel,
} from '../src/utils/backup';
import { sanitizeAvatarUri } from '../src/utils/format';
import { Member, PaymentTransaction } from '../src/types';

describe('Streaming & Large Backup JSON Restore Compatibility', () => {
  it('encodes and decodes multi-byte UTF-8 characters split across arbitrary chunk boundaries', () => {
    const sample = 'Hello ₹1,500 • रॉयल जिम 🎉 "quoted \\"text\\""';
    const bytes = encodeUtf8(sample);

    // Feed 3 bytes at a time so multi-byte sequences (₹ = 3B, emoji = 4B) get split mid-character
    const decoder = new Utf8StreamDecoder();
    const out: string[] = [];
    for (let i = 0; i < bytes.length; i += 3) {
      out.push(decoder.push(bytes.subarray(i, i + 3)));
    }
    out.push(decoder.flush());

    expect(out.join('')).toBe(sample);
  });

  it('stream-parses large multi-thousand member JSON payloads chunk-by-chunk with braces inside strings', () => {
    const fakePhoto = `data:image/jpeg;base64,${'A'.repeat(2048)}`;
    const members = Array.from({ length: 1200 }, (_, i) => ({
      id: `M-${i + 1}`,
      fullName: `Member ${i + 1} ₹`,
      phone: `98765${String(i).padStart(5, '0')}`,
      initials: 'MM',
      status: i % 2 === 0 ? 'PAID' : 'PENDING',
      dueAmount: i % 2 === 0 ? 0 : 500,
      dueStatusText: 'Due',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500,
      joinedDate: '01 Dec 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      photoUri: i < 200 ? fakePhoto : undefined,
      history: [],
    }));

    const payments = Array.from({ length: 2400 }, (_, i) => ({
      id: `TXN-${i + 1}`,
      receiptNumber: `RG-2026-${1001 + i}`,
      memberId: `M-${(i % 1200) + 1}`,
      memberName: `Member ${(i % 1200) + 1}`,
      memberPhone: '9876543210',
      memberInitials: 'MM',
      amount: 500,
      mode: i % 2 === 0 ? 'UPI' : 'CASH',
      dateGroup: 'TODAY',
      dateStr: '01 Dec 2026',
      time: '09:00 AM',
      status: 'Completed',
    }));

    const jsonStr =
      '\uFEFF' +
      JSON.stringify(
        {
          app: 'RoyalGym',
          version: '3.0',
          exportedAt: '2026-12-13T10:00:00.000Z',
          receiptSeq: 3405,
          memberSeq: 1301,
          settings: {
            gymName: 'Royal Gym',
            whatsAppTemplate: 'Hello {name}, fee {amount} for {gym}!',
            plans: [{ id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 }],
          },
          members,
          payments,
        },
        null,
        2
      );

    const bytes = encodeUtf8(jsonStr);
    const decoder = new Utf8StreamDecoder();
    const scanner = new StreamingBackupScanner();
    const parsedMembers: Member[] = [];
    const parsedPayments: PaymentTransaction[] = [];

    const CHUNK = 16 * 1024;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const text = decoder.push(bytes.subarray(i, i + CHUNK));
      if (!text) continue;
      for (const item of scanner.feed(text)) {
        const obj = JSON.parse(item.raw);
        if (item.kind === 'member') {
          // Simulate extracting Base64 avatar to disk immediately to free heap
          if (typeof obj.photoUri === 'string' && obj.photoUri.startsWith('data:')) {
            obj.photoUri = `file:///avatars/${obj.id}.jpg`;
          }
          parsedMembers.push(obj as Member);
        } else {
          parsedPayments.push(obj as PaymentTransaction);
        }
      }
    }
    const tail = decoder.flush();
    if (tail) {
      for (const item of scanner.feed(tail)) {
        const obj = JSON.parse(item.raw);
        if (item.kind === 'member') parsedMembers.push(obj as Member);
        else parsedPayments.push(obj as PaymentTransaction);
      }
    }

    const result = scanner.finalize(parsedMembers, parsedPayments);
    expect(result.members).toHaveLength(1200);
    expect(result.payments).toHaveLength(2400);
    expect(result.receiptSeq).toBe(3405);
    expect(result.memberSeq).toBe(1301);
    expect(result.settings.gymName).toBe('Royal Gym');
    expect(result.settings.whatsAppTemplate).toBe('Hello {name}, fee {amount} for {gym}!');
    expect(result.members[0].photoUri).toBe('file:///avatars/M-1.jpg');
  });

  it('normalizes legacy envelopes, { data } wrappers, BOM JSON strings, and raw member arrays', () => {
    const rawArray = parseBackupJsonSafely('\uFEFF[{"id":"M-1","fullName":"Aman"}]');
    expect(rawArray.app).toBe('RoyalGym');
    expect(rawArray.members).toHaveLength(1);
    expect(rawArray.payments).toEqual([]);

    const wrapped = normalizeBackupPayload({
      data: {
        version: 3,
        members: [{ id: 'M-2', fullName: 'Ravi' }],
      },
    });
    expect(wrapped.members).toHaveLength(1);
    expect(wrapped.members[0].id).toBe('M-2');
    expect(formatBytesLabel(104 * 1024 * 1024)).toBe('104.0 MB');
  });

  it('processes items cleanly in bounded async batches', async () => {
    const input = Array.from({ length: 25 }, (_, i) => i);
    const out = await mapInBatches(input, 10, async (n) => n * 2);
    expect(out).toHaveLength(25);
    expect(out[24]).toBe(48);
  });

  it('normalizes multi-line raster Base64 avatars while blocking SVG/script URIs', () => {
    const wrapped = '  DATA:IMAGE/JPEG;BASE64,/9j/4AAQ\nSkZJRg== \r\n';
    expect(sanitizeAvatarUri(wrapped)).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    expect(sanitizeAvatarUri('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined();
    expect(sanitizeAvatarUri('javascript:alert(1)')).toBeUndefined();
  });
});

it.each(['[]', '{"members":[],"payments":[]}', '{"app":"RoyalGym","members":[null]}', '{"app":"RoyalGym","members":[],"payments":{}}'])('blocks a destructive malformed restore %s', raw => {
  expect(() => parseBackupJsonSafely(raw)).toThrow();
  const scanner = new StreamingBackupScanner();
  expect(() => { scanner.feed(raw); scanner.finalize([], []); }).toThrow();
});
