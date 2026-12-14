import { GymBackupData, GymSettings, Member, PaymentTransaction } from '../types';

/**
 * Strips leading UTF-8 BOM and surrounding whitespace before JSON parsing.
 */
export function stripJsonBom(raw: string): string {
  return raw.replace(/^\uFEFF/, '').trim();
}

/**
 * Formats byte lengths concisely for large backup summary cards.
 */
export function formatBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Processes async work in bounded chunks and yields to the JS event loop
 * between batches so large member rosters (500–3,000+) do not freeze the UI
 * or overwhelm the native FileSystem bridge.
 */
export async function mapInBatches<T, R>(
  items: T[],
  batchSize: number,
  mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  const size = Math.max(1, batchSize);
  for (let i = 0; i < items.length; i += size) {
    const slice = items.slice(i, i + size);
    const batchOut = await Promise.all(
      slice.map((item, offset) => mapper(item, i + offset))
    );
    results.push(...batchOut);
    if (i + size < items.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }
  return results;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v));

/**
 * Normalizes Royal Gym v1/v2/v3 backup payloads, raw DatabaseEnvelopes,
 * `{ data }` wrappers, and raw member arrays into a canonical `GymBackupData`.
 */
export function normalizeBackupPayload(raw: unknown): GymBackupData {
  let candidate: unknown = raw;

  // Handle accidental double-encoded JSON strings
  if (typeof candidate === 'string') {
    const cleaned = stripJsonBom(candidate);
    if (!cleaned) {
      throw new Error('Backup data is empty.');
    }
    candidate = JSON.parse(cleaned);
  }

  // Unwrap `{ data: ... }` or `{ backup: ... }` envelopes
  if (isRecord(candidate)) {
    if (isRecord(candidate.data) && Array.isArray(candidate.data.members)) {
      candidate = candidate.data;
    } else if (isRecord(candidate.backup) && Array.isArray(candidate.backup.members)) {
      candidate = candidate.backup;
    }
  }

  // Allow direct array of member objects (e.g. external JSON export)
  if (Array.isArray(candidate)) {
    const validRows = candidate.filter(isRecord);
    if (validRows.length === 0 && candidate.length > 0) {
      throw new Error('Backup array does not contain valid member records.');
    }
    return {
      app: 'RoyalGym',
      version: '3.0',
      exportedAt: new Date().toISOString(),
      settings: {} as GymSettings,
      members: validRows as unknown as Member[],
      payments: [],
      receiptSeq: 1001,
      memberSeq: 101,
    };
  }

  if (!isRecord(candidate) || !Array.isArray(candidate.members)) {
    throw new Error('Invalid Royal Gym backup file structure (missing members list).');
  }

  // If `app` tag is present, allow RoyalGym / Royal Gym (case-insensitive)
  if (typeof candidate.app === 'string' && candidate.app.trim().length > 0) {
    const normalizedApp = candidate.app.replace(/\s+/g, '').toLowerCase();
    if (normalizedApp !== 'royalgym') {
      throw new Error(`Unsupported backup source: ${candidate.app}`);
    }
  }

  const safeMembers = candidate.members.filter(isRecord) as unknown as Member[];
  const safePayments = Array.isArray(candidate.payments)
    ? (candidate.payments.filter(isRecord) as unknown as PaymentTransaction[])
    : [];

  return {
    app: 'RoyalGym',
    version:
      typeof candidate.version === 'string' || typeof candidate.version === 'number'
        ? String(candidate.version)
        : '3.0',
    exportedAt:
      typeof candidate.exportedAt === 'string'
        ? candidate.exportedAt
        : typeof candidate.timestamp === 'string'
        ? candidate.timestamp
        : new Date().toISOString(),
    settings: isRecord(candidate.settings)
      ? (candidate.settings as unknown as GymSettings)
      : ({} as GymSettings),
    members: safeMembers,
    payments: safePayments,
    receiptSeq:
      typeof candidate.receiptSeq === 'number' && Number.isFinite(candidate.receiptSeq)
        ? candidate.receiptSeq
        : 1001,
    memberSeq:
      typeof candidate.memberSeq === 'number' && Number.isFinite(candidate.memberSeq)
        ? candidate.memberSeq
        : 101,
  };
}

/**
 * Strips BOM, parses JSON safely, and normalizes to canonical `GymBackupData`.
 */
export function parseBackupJsonSafely(jsonText: string): GymBackupData {
  const cleaned = stripJsonBom(jsonText);
  if (!cleaned) {
    throw new Error('Selected backup file is empty.');
  }
  const parsed = JSON.parse(cleaned);
  return normalizeBackupPayload(parsed);
}
