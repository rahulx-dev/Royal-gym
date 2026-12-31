import { GymBackupData, GymPlanConfig, GymSettings, Member, PaymentTransaction } from '../types';

export const MAX_SUPPORTED_BACKUP_MAJOR = 3;
export const MAX_BACKUP_FILE_BYTES = 150 * 1024 * 1024; // 150 MB safety cap against OOM/DoS

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Validates that an imported backup's version tag does not exceed the supported major schema version.
 * Accepts legacy Royal Gym formats ('1.0', '2.0', '3.0', numeric 1..3, or missing version).
 */
export function validateBackupVersionTag(rawVersion: unknown): string {
  if (rawVersion === undefined || rawVersion === null || rawVersion === '') {
    return '3.0';
  }
  if (typeof rawVersion !== 'string' && typeof rawVersion !== 'number') {
    throw new Error('Invalid backup version format.');
  }
  const tag = String(rawVersion).trim();
  const majorMatch = tag.match(/^(\d+)/);
  if (!majorMatch) {
    throw new Error(`Invalid backup version tag: ${tag}`);
  }
  const major = parseInt(majorMatch[1], 10);
  if (!Number.isFinite(major) || major < 1 || major > MAX_SUPPORTED_BACKUP_MAJOR) {
    throw new Error(
      `Unsupported backup version (${tag}). Please update Royal Gym before restoring this file.`
    );
  }
  return tag;
}

/**
 * Saves the mandatory pre-restore safety snapshot and aborts restore if writing fails,
 * ensuring existing gym data is never overwritten without a verified fallback copy.
 */
export async function persistPreRestoreSafetySnapshot(
  writer: () => Promise<void>
): Promise<void> {
  try {
    await writer();
  } catch (err) {
    const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
    throw new Error(
      `Could not save pre-restore safety backup of your existing data${detail}. Restore cancelled to prevent data loss.`
    );
  }
}

/**
 * Sanitizes imported GymSettings & custom plans so malformed fields (null plan names,
 * negative fees, prototype keys, NaN durations) can never crash migrations or UI screens.
 */
export function sanitizeImportedSettings(rawSettings: unknown): GymSettings {
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) {
    return {} as GymSettings;
  }

  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawSettings as Record<string, unknown>)) {
    if (!UNSAFE_KEYS.has(k)) {
      clean[k] = v;
    }
  }

  clean.gymName = typeof clean.gymName === 'string' ? clean.gymName.trim().slice(0, 120) : '';
  clean.location = typeof clean.location === 'string' ? clean.location.trim().slice(0, 160) : '';
  if (clean.ownerName !== undefined) {
    clean.ownerName =
      typeof clean.ownerName === 'string' ? clean.ownerName.trim().slice(0, 120) : '';
  }
  if (clean.phone !== undefined) {
    clean.phone = typeof clean.phone === 'string' ? clean.phone.trim().slice(0, 24) : '';
  }
  if (clean.gymAddress !== undefined) {
    clean.gymAddress =
      typeof clean.gymAddress === 'string' ? clean.gymAddress.trim().slice(0, 200) : '';
  }
  if (clean.whatsAppTemplate !== undefined) {
    clean.whatsAppTemplate =
      typeof clean.whatsAppTemplate === 'string' ? clean.whatsAppTemplate.slice(0, 1000) : '';
  }
  if (clean.dailySummaryTime !== undefined) {
    clean.dailySummaryTime =
      typeof clean.dailySummaryTime === 'string' && clean.dailySummaryTime.trim()
        ? clean.dailySummaryTime.trim().slice(0, 20)
        : '08:00 AM';
  }
  if (clean.dueDatePolicy !== undefined) {
    clean.dueDatePolicy =
      clean.dueDatePolicy === '1st of every month'
        ? '1st of every month'
        : 'Same day as joining date';
  }
  if (clean.absentMonthPolicy !== undefined) {
    clean.absentMonthPolicy =
      typeof clean.absentMonthPolicy === 'boolean' ? clean.absentMonthPolicy : true;
  }
  if (clean.notificationReminders !== undefined) {
    clean.notificationReminders =
      typeof clean.notificationReminders === 'boolean' ? clean.notificationReminders : true;
  }

  for (const feeKey of ['monthlyFee', 'quarterlyFee', 'admissionFee'] as const) {
    if (clean[feeKey] !== undefined) {
      const n = Number(clean[feeKey]);
      clean[feeKey] = Number.isFinite(n) && n >= 0 ? Math.min(10_000_000, Math.round(n)) : undefined;
    }
  }

  if (Array.isArray(clean.plans)) {
    const safePlans: GymPlanConfig[] = [];
    for (let i = 0; i < clean.plans.length; i++) {
      const rawPlan = clean.plans[i];
      if (!rawPlan || typeof rawPlan !== 'object' || Array.isArray(rawPlan)) continue;
      const p = rawPlan as Record<string, unknown>;
      const rawDur = Number(p.durationMonths);
      const durationMonths =
        Number.isFinite(rawDur) && rawDur >= 1 ? Math.min(120, Math.round(rawDur)) : 1;
      const rawFee = Number(p.fee);
      const fee = Number.isFinite(rawFee) && rawFee >= 0 ? Math.min(10_000_000, Math.round(rawFee)) : 0;
      const rawName = typeof p.name === 'string' ? p.name.trim() : '';
      const name =
        rawName.length > 0
          ? rawName.slice(0, 80)
          : `${durationMonths} ${durationMonths === 1 ? 'Month' : 'Months'} Plan`;
      const id =
        typeof p.id === 'string' && p.id.trim().length > 0 ? p.id.trim() : `plan_import_${i + 1}`;

      safePlans.push({
        id,
        name,
        durationMonths,
        fee,
        ...(typeof p.badge === 'string' && p.badge.trim() ? { badge: p.badge.trim().slice(0, 32) } : {}),
        ...(typeof p.subtitle === 'string' && p.subtitle.trim()
          ? { subtitle: p.subtitle.trim().slice(0, 100) }
          : {}),
      });
    }
    clean.plans = safePlans;
  } else if (clean.plans !== undefined) {
    delete clean.plans;
  }

  return clean as unknown as GymSettings;
}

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
export function normalizeBackupPayload(raw: unknown, strict = false): GymBackupData {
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
    if ((strict && (!validRows.length || validRows.length !== candidate.length)) || (validRows.length === 0 && candidate.length > 0)) {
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

  // Reject unknown objects that lack BOTH an app/version marker and any actual data
  const hasAppOrVersionTag =
    (typeof candidate.app === 'string' && candidate.app.trim().length > 0) ||
    (candidate.version !== undefined && candidate.version !== null && candidate.version !== '');
  if (!hasAppOrVersionTag && candidate.members.length === 0) {
    throw new Error('Unrecognized or empty backup object (missing Royal Gym metadata).');
  }

  // If `app` tag is present, allow RoyalGym / Royal Gym (case-insensitive)
  if (typeof candidate.app === 'string' && candidate.app.trim().length > 0) {
    const normalizedApp = candidate.app.replace(/\s+/g, '').toLowerCase();
    if (normalizedApp !== 'royalgym') {
      throw new Error(`Unsupported backup source: ${candidate.app}`);
    }
  }

  const version = validateBackupVersionTag(candidate.version);
  if (strict && !Array.isArray(candidate.payments) && (candidate.payments !== undefined || candidate.paymentCount)) {
    throw new Error('Missing or invalid payment records. Restore cancelled.');
  }

  const seenMemberIds = new Set<string>();
  const safeMembers: Member[] = [];
  for (const m of candidate.members) {
    if (
      !isRecord(m) ||
      (typeof m.id !== 'string' && typeof m.fullName !== 'string' && typeof m.name !== 'string')
    ) {
      continue;
    }
    const idKey = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : '';
    if (idKey) {
      if (seenMemberIds.has(idKey)) continue;
      seenMemberIds.add(idKey);
    }
    safeMembers.push(m as unknown as Member);
  }

  const seenPaymentIds = new Set<string>();
  const safePayments: PaymentTransaction[] = [];
  if (Array.isArray(candidate.payments)) {
    for (const p of candidate.payments) {
      if (
        !isRecord(p) ||
        typeof p.amount !== 'number' ||
        !Number.isFinite(p.amount) ||
        p.amount < 0
      ) {
        continue;
      }
      const idKey = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : '';
      if (idKey) {
        if (seenPaymentIds.has(idKey)) continue;
        seenPaymentIds.add(idKey);
      }
      safePayments.push(p as unknown as PaymentTransaction);
    }
  }

  if (
    typeof candidate.memberCount === 'number' &&
    Number.isFinite(candidate.memberCount) &&
    candidate.memberCount !== candidate.members.length
  ) {
    throw new Error(
      `Backup file appears incomplete (expected ${candidate.memberCount} members, found ${candidate.members.length}).`
    );
  }
  if (
    typeof candidate.paymentCount === 'number' &&
    Number.isFinite(candidate.paymentCount) &&
    Array.isArray(candidate.payments) &&
    candidate.paymentCount !== candidate.payments.length
  ) {
    throw new Error(
      `Backup file appears incomplete (expected ${candidate.paymentCount} payments, found ${candidate.payments.length}).`
    );
  }

  if (strict && (safeMembers.length !== candidate.members.length ||
      (Array.isArray(candidate.payments) && safePayments.length !== candidate.payments.length))) {
    throw new Error('Invalid or duplicate member or payment records. Restore cancelled.');
  }

  return {
    app: 'RoyalGym',
    version,
    exportedAt:
      typeof candidate.exportedAt === 'string'
        ? candidate.exportedAt
        : typeof candidate.timestamp === 'string'
        ? candidate.timestamp
        : new Date().toISOString(),
    settings: sanitizeImportedSettings(candidate.settings),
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
  return normalizeBackupPayload(parsed, true);
}
