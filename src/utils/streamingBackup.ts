import { File, FileMode } from 'expo-file-system';
import { GymBackupData, GymSettings, Member, PaymentTransaction } from '../types';
import {
  MAX_BACKUP_FILE_BYTES,
  sanitizeImportedSettings,
  stripJsonBom,
  validateBackupVersionTag,
} from './backup';

export interface StreamingBackupProgress {
  phase: 'reading' | 'avatars' | 'saving' | 'writing';
  processedBytes: number;
  totalBytes: number;
  membersProcessed: number;
  paymentsProcessed: number;
}

/**
 * Pure UTF-8 encoder (no dependency on host `TextEncoder` edge cases).
 * Safe for Hermes, iOS JSC, Web, and Node/Vitest.
 */
export function encodeUtf8(str: string): Uint8Array {
  if (!str) return new Uint8Array(0);
  const out = new Uint8Array(str.length * 3);
  let pos = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      out[pos++] = code;
    } else if (code < 0x800) {
      out[pos++] = 0xc0 | (code >> 6);
      out[pos++] = 0x80 | (code & 0x3f);
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        const cp = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        out[pos++] = 0xf0 | (cp >> 18);
        out[pos++] = 0x80 | ((cp >> 12) & 0x3f);
        out[pos++] = 0x80 | ((cp >> 6) & 0x3f);
        out[pos++] = 0x80 | (cp & 0x3f);
        i++;
      } else {
        out[pos++] = 0xef;
        out[pos++] = 0xbf;
        out[pos++] = 0xbd;
      }
    } else if (code >= 0xd800 && code <= 0xdfff) {
      out[pos++] = 0xef;
      out[pos++] = 0xbf;
      out[pos++] = 0xbd;
    } else {
      out[pos++] = 0xe0 | (code >> 12);
      out[pos++] = 0x80 | ((code >> 6) & 0x3f);
      out[pos++] = 0x80 | (code & 0x3f);
    }
  }
  return out.subarray(0, pos);
}

/**
 * Stateful UTF-8 byte-stream decoder that handles multi-byte sequences split
 * across arbitrary chunk boundaries (e.g. 512 KB reads).
 */
export class Utf8StreamDecoder {
  private pending: number[] = [];
  private strippedBom = false;

  push(bytes: Uint8Array): string {
    const out: string[] = [];
    let i = 0;

    // Combine any leftover multi-byte sequence from previous chunk
    if (this.pending.length > 0) {
      const first = this.pending[0];
      const expectedLen = first < 0xe0 ? 2 : first < 0xf0 ? 3 : 4;
      while (this.pending.length < expectedLen && i < bytes.length) {
        this.pending.push(bytes[i++]);
      }
      if (this.pending.length === expectedLen) {
        out.push(this.decodeCodePoint(this.pending));
        this.pending = [];
      } else {
        return '';
      }
    }

    while (i < bytes.length) {
      const b0 = bytes[i];
      if (b0 < 0x80) {
        out.push(String.fromCharCode(b0));
        i++;
      } else if ((b0 & 0xe0) === 0xc0) {
        if (i + 1 >= bytes.length) {
          this.pending = [b0];
          break;
        }
        out.push(this.decodeCodePoint([b0, bytes[i + 1]]));
        i += 2;
      } else if ((b0 & 0xf0) === 0xe0) {
        if (i + 2 >= bytes.length) {
          this.pending = Array.from(bytes.slice(i));
          break;
        }
        out.push(this.decodeCodePoint([b0, bytes[i + 1], bytes[i + 2]]));
        i += 3;
      } else if ((b0 & 0xf8) === 0xf0) {
        if (i + 3 >= bytes.length) {
          this.pending = Array.from(bytes.slice(i));
          break;
        }
        out.push(this.decodeCodePoint([b0, bytes[i + 1], bytes[i + 2], bytes[i + 3]]));
        i += 4;
      } else {
        out.push('\ufffd');
        i++;
      }
    }

    let str = out.join('');
    if (!this.strippedBom && str.length > 0) {
      this.strippedBom = true;
      if (str.charCodeAt(0) === 0xfeff) {
        str = str.slice(1);
      }
    }
    return str;
  }

  flush(): string {
    if (this.pending.length === 0) return '';
    this.pending = [];
    return '\ufffd';
  }

  private decodeCodePoint(seq: number[]): string {
    if (seq.length === 2) {
      const cp = ((seq[0] & 0x1f) << 6) | (seq[1] & 0x3f);
      return String.fromCharCode(cp);
    }
    if (seq.length === 3) {
      const cp = ((seq[0] & 0x0f) << 12) | ((seq[1] & 0x3f) << 6) | (seq[2] & 0x3f);
      return String.fromCharCode(cp);
    }
    const cp =
      ((seq[0] & 0x07) << 18) |
      ((seq[1] & 0x3f) << 12) |
      ((seq[2] & 0x3f) << 6) |
      (seq[3] & 0x3f);
    if (cp <= 0xffff) return String.fromCharCode(cp);
    const adj = cp - 0x10000;
    return String.fromCharCode(0xd800 + (adj >> 10), 0xdc00 + (adj & 0x3ff));
  }
}

type ParserSection =
  | 'init'
  | 'root_obj'
  | 'root_key'
  | 'root_colon'
  | 'root_value_scalar'
  | 'root_value_obj'
  | 'members_array'
  | 'members_item'
  | 'payments_array'
  | 'payments_item'
  | 'skip_array'
  | 'done';

/**
 * Incremental streaming JSON backup parser.
 * Parses one member / payment object at a time directly from small text chunks so
 * 100 MB+ Royal Gym backups (e.g., thousands of Base64 avatars) never blow up JS heap.
 */
export class StreamingBackupScanner {
  private state: ParserSection = 'init';
  private rootKind: 'obj' | 'array' | null = null;
  private inString = false;
  private escaped = false;
  private tokenBuf: string[] = [];
  private activeKey = '';
  private nestedDepth = 0;
  private wrapperUnwrapped = false;

  private appTag?: string;
  private versionTag?: string;
  private exportedAt?: string;
  private settings: Record<string, unknown> = {};
  private receiptSeq = 1001;
  private memberSeq = 101;
  private sawMembersSection = false;
  private membersClosed = false;
  private sawPaymentsSection = false;
  private paymentsClosed = false;
  private sawRootClosed = false;
  private expectedMemberCount?: number;
  private expectedPaymentCount?: number;

  private pendingItems: { kind: 'member' | 'payment'; raw: string }[] = [];

  feed(chunk: string): { kind: 'member' | 'payment'; raw: string }[] {
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];

      if (this.state === 'done') {
        if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
          continue;
        }
        throw new Error('Malformed trailing characters after end of backup JSON.');
      }

      if (this.state === 'init') {
        if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\ufeff') {
          continue;
        }
        if (ch === '{') {
          this.rootKind = 'obj';
          this.state = 'root_obj';
          continue;
        }
        if (ch === '[') {
          this.rootKind = 'array';
          this.sawMembersSection = true;
          this.state = 'members_array';
          continue;
        }
        throw new Error('Invalid Royal Gym backup JSON.');
      }

      if (this.state === 'root_obj') {
        if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') {
          continue;
        }
        if (ch === '"') {
          this.tokenBuf = [];
          this.inString = true;
          this.escaped = false;
          this.state = 'root_key';
          continue;
        }
        if (ch === '}') {
          if (this.wrapperUnwrapped) {
            this.wrapperUnwrapped = false;
            continue;
          }
          this.sawRootClosed = true;
          this.state = 'done';
          continue;
        }
        throw new Error('Malformed JSON object in backup.');
      }

      if (this.state === 'root_key') {
        if (this.escaped) {
          this.tokenBuf.push(ch);
          this.escaped = false;
          continue;
        }
        if (ch === '\\') {
          this.tokenBuf.push(ch);
          this.escaped = true;
          continue;
        }
        if (ch === '"') {
          this.inString = false;
          this.activeKey = JSON.parse(`"${this.tokenBuf.join('')}"`) as string;
          this.tokenBuf = [];
          this.state = 'root_colon';
          continue;
        }
        this.tokenBuf.push(ch);
        continue;
      }

      if (this.state === 'root_colon') {
        if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') continue;
        if (ch === ':') {
          // Wait for first value character
          this.tokenBuf = [];
          this.state = 'root_value_scalar';
          continue;
        }
        throw new Error('Expected ":" in backup JSON.');
      }

      if (this.state === 'root_value_scalar') {
        if (this.tokenBuf.length === 0) {
          if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') continue;
          if ((this.activeKey === 'members' || this.activeKey === 'payments') && ch !== '[') {
            throw new Error('Invalid member or payment list. Restore cancelled.');
          }
          if (ch === '[') {
            if (this.activeKey === 'members') {
              this.sawMembersSection = true;
              this.membersClosed = false;
              this.state = 'members_array';
              continue;
            }
            if (this.activeKey === 'payments') {
              this.sawPaymentsSection = true;
              this.paymentsClosed = false;
              this.state = 'payments_array';
              continue;
            }
            this.nestedDepth = 1;
            this.inString = false;
            this.escaped = false;
            this.state = 'skip_array';
            continue;
          }
          if (ch === '{') {
            if (
              !this.wrapperUnwrapped &&
              !this.sawMembersSection &&
              (this.activeKey === 'data' || this.activeKey === 'backup')
            ) {
              this.wrapperUnwrapped = true;
              this.state = 'root_obj';
              continue;
            }
            this.tokenBuf = ['{'];
            this.nestedDepth = 1;
            this.inString = false;
            this.escaped = false;
            this.state = 'root_value_obj';
            continue;
          }
          if (ch === '"') {
            this.inString = true;
            this.escaped = false;
            this.tokenBuf.push(ch);
            continue;
          }
          this.tokenBuf.push(ch);
          continue;
        }

        if (this.inString) {
          this.tokenBuf.push(ch);
          if (this.escaped) {
            this.escaped = false;
          } else if (ch === '\\') {
            this.escaped = true;
          } else if (ch === '"') {
            this.inString = false;
          }
          continue;
        }

        if (ch === ',' || ch === '}') {
          this.commitScalarField(this.activeKey, this.tokenBuf.join('').trim());
          this.tokenBuf = [];
          if (ch === '}') {
            if (this.wrapperUnwrapped) {
              this.wrapperUnwrapped = false;
              this.state = 'root_obj';
            } else {
              this.sawRootClosed = true;
              this.state = 'done';
            }
          } else {
            this.state = 'root_obj';
          }
          continue;
        }
        this.tokenBuf.push(ch);
        continue;
      }

      if (this.state === 'root_value_obj') {
        this.tokenBuf.push(ch);
        if (this.inString) {
          if (this.escaped) {
            this.escaped = false;
          } else if (ch === '\\') {
            this.escaped = true;
          } else if (ch === '"') {
            this.inString = false;
          }
          continue;
        }
        if (ch === '"') {
          this.inString = true;
        } else if (ch === '{') {
          this.nestedDepth++;
        } else if (ch === '}') {
          this.nestedDepth--;
          if (this.nestedDepth === 0) {
            if (this.activeKey === 'settings') {
              const parsedSettings = JSON.parse(this.tokenBuf.join(''));
              if (parsedSettings && typeof parsedSettings === 'object') {
                this.settings = parsedSettings as Record<string, unknown>;
              }
            }
            this.tokenBuf = [];
            this.state = 'root_obj';
          }
        }
        continue;
      }

      if (this.state === 'skip_array') {
        if (this.inString) {
          if (this.escaped) {
            this.escaped = false;
          } else if (ch === '\\') {
            this.escaped = true;
          } else if (ch === '"') {
            this.inString = false;
          }
          continue;
        }
        if (ch === '"') {
          this.inString = true;
        } else if (ch === '[') {
          this.nestedDepth++;
        } else if (ch === ']') {
          this.nestedDepth--;
          if (this.nestedDepth === 0) {
            this.state = 'root_obj';
          }
        }
        continue;
      }

      if (this.state === 'members_array' || this.state === 'payments_array') {
        if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') {
          continue;
        }
        if (ch === ']') {
          if (this.state === 'members_array') {
            this.membersClosed = true;
            if (this.rootKind === 'array') {
              this.sawRootClosed = true;
              this.state = 'done';
              continue;
            }
          } else {
            this.paymentsClosed = true;
          }
          this.state = 'root_obj';
          continue;
        }
        if (ch === '{') {
          this.tokenBuf = ['{'];
          this.nestedDepth = 1;
          this.inString = false;
          this.escaped = false;
          this.state = this.state === 'members_array' ? 'members_item' : 'payments_item';
          continue;
        }
        throw new Error('Invalid member or payment record. Restore cancelled.');
      }

      if (this.state === 'members_item' || this.state === 'payments_item') {
        this.tokenBuf.push(ch);
        if (this.inString) {
          if (this.escaped) {
            this.escaped = false;
          } else if (ch === '\\') {
            this.escaped = true;
          } else if (ch === '"') {
            this.inString = false;
          }
          continue;
        }
        if (ch === '"') {
          this.inString = true;
        } else if (ch === '{') {
          this.nestedDepth++;
        } else if (ch === '}') {
          this.nestedDepth--;
          if (this.nestedDepth === 0) {
            const raw = this.tokenBuf.join('');
            this.tokenBuf = [];
            this.pendingItems.push({
              kind: this.state === 'members_item' ? 'member' : 'payment',
              raw,
            });
            this.state = this.state === 'members_item' ? 'members_array' : 'payments_array';
          }
        }
      }
    }

    const ready = this.pendingItems;
    this.pendingItems = [];
    return ready;
  }

  private commitScalarField(key: string, rawLiteral: string): void {
    if (!rawLiteral) return;
    try {
      const value = JSON.parse(rawLiteral);
      if (key === 'app' && typeof value === 'string') {
        this.appTag = value;
        const normalized = value.replace(/\s+/g, '').toLowerCase();
        if (normalized && normalized !== 'royalgym') {
          throw new Error(`Unsupported backup source: ${value}`);
        }
      } else if (key === 'version' && (typeof value === 'string' || typeof value === 'number')) {
        this.versionTag = validateBackupVersionTag(value);
      } else if ((key === 'exportedAt' || key === 'timestamp') && typeof value === 'string') {
        this.exportedAt = value;
      } else if (key === 'receiptSeq' && typeof value === 'number' && Number.isFinite(value)) {
        this.receiptSeq = value;
      } else if (key === 'memberSeq' && typeof value === 'number' && Number.isFinite(value)) {
        this.memberSeq = value;
      } else if (key === 'memberCount' && typeof value === 'number' && Number.isFinite(value)) {
        this.expectedMemberCount = value;
      } else if (key === 'paymentCount' && typeof value === 'number' && Number.isFinite(value)) {
        this.expectedPaymentCount = value;
      }
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.startsWith('Unsupported backup source:') ||
          err.message.startsWith('Unsupported backup version') ||
          err.message.startsWith('Invalid backup version'))
      ) {
        throw err;
      }
    }
  }

  finalize(members: Member[], payments: PaymentTransaction[]): GymBackupData {
    if (!this.sawMembersSection) {
      throw new Error('Invalid Royal Gym backup file structure (missing members list).');
    }
    if (
      !this.membersClosed ||
      (this.sawPaymentsSection && !this.paymentsClosed) ||
      !this.sawRootClosed ||
      this.state !== 'done' ||
      this.inString ||
      this.nestedDepth !== 0 ||
      this.tokenBuf.length > 0
    ) {
      throw new Error(
        'Backup file is incomplete or truncated. Restore cancelled to protect existing data.'
      );
    }
    if (this.appTag) {
      const normalized = this.appTag.replace(/\s+/g, '').toLowerCase();
      if (normalized !== 'royalgym') {
        throw new Error(`Unsupported backup source: ${this.appTag}`);
      }
    }
    if (!members.length && (this.rootKind === 'array' || (!this.appTag && !this.versionTag))) {
      throw new Error('Unrecognized empty backup. Restore cancelled.');
    }
    const validatedVersion = validateBackupVersionTag(this.versionTag);
    if (
      this.expectedMemberCount !== undefined &&
      this.expectedMemberCount !== members.length
    ) {
      throw new Error(
        `Backup file is incomplete (expected ${this.expectedMemberCount} members, found ${members.length}).`
      );
    }
    if (
      this.expectedPaymentCount !== undefined &&
      this.expectedPaymentCount !== payments.length
    ) {
      throw new Error(
        `Backup file is incomplete (expected ${this.expectedPaymentCount} payments, found ${payments.length}).`
      );
    }

    return {
      app: 'RoyalGym',
      version: validatedVersion,
      exportedAt: this.exportedAt || new Date().toISOString(),
      settings: sanitizeImportedSettings(this.settings),
      members,
      payments,
      receiptSeq: this.receiptSeq,
      memberSeq: this.memberSeq,
    };
  }
}

/**
 * Streams a local or content URI backup JSON file in 512 KB chunks via native FileHandle,
 * transforming each member's embedded Base64 photo directly onto disk as it arrives.
 */
export async function streamParseBackupFileUri(
  fileUri: string,
  options: {
    transformMember?: (member: Member) => Promise<Member>;
    onProgress?: (progress: StreamingBackupProgress) => void;
    chunkBytes?: number;
  } = {}
): Promise<GymBackupData> {
  const chunkSize = options.chunkBytes ?? 512 * 1024;
  const decoder = new Utf8StreamDecoder();
  const scanner = new StreamingBackupScanner();
  const members: Member[] = [];
  const payments: PaymentTransaction[] = [];
  let processedBytes = 0;

  const pushChunk = async (chunk: Uint8Array, totalBytes: number) => {
    processedBytes += chunk.length;
    const text = decoder.push(chunk);
    if (text) {
      const parsedSlices = scanner.feed(text);
      for (let idx = 0; idx < parsedSlices.length; idx++) {
        const item = parsedSlices[idx];
        const obj = JSON.parse(item.raw);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
        if (item.kind === 'member') {
          const finalMember = options.transformMember
            ? await options.transformMember(obj as Member)
            : (obj as Member);
          members.push(finalMember);
        } else {
          payments.push(obj as PaymentTransaction);
        }
        if ((idx + 1) % 25 === 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }
    }

    options.onProgress?.({
      phase: 'reading',
      processedBytes,
      totalBytes,
      membersProcessed: members.length,
      paymentsProcessed: payments.length,
    });

    // Yield briefly between 512 KB chunks so UI progress stays smooth
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  };

  let nativeFile: File | null = null;
  try {
    nativeFile = new File(fileUri);
  } catch {
    nativeFile = null;
  }

  if (nativeFile && typeof (nativeFile as { open?: unknown }).open === 'function') {
    const handle = nativeFile.open(FileMode.ReadOnly);
    const totalBytes = handle.size ?? 0;
    if (totalBytes > MAX_BACKUP_FILE_BYTES) {
      try {
        handle.close();
      } catch {
        // Ignore already-closed handle
      }
      throw new Error('Backup file exceeds maximum safe limit (150 MB).');
    }

    try {
      while (true) {
        const chunk = await handle.readBytes(chunkSize);
        if (chunk.length === 0) break;
        if (processedBytes + chunk.length > MAX_BACKUP_FILE_BYTES) {
          throw new Error('Backup file exceeds maximum safe limit (150 MB).');
        }
        await pushChunk(chunk, totalBytes);
      }
    } finally {
      try {
        handle.close();
      } catch {
        // Ignore already-closed handle
      }
    }
  } else {
    // Web / blob: / data: / HTTP URI streaming fallback
    const response = await fetch(fileUri);
    if (!response.ok) {
      throw new Error('Could not read the selected backup file.');
    }
    const headerLen = Number(response.headers?.get?.('content-length') || 0);
    const totalBytes = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : 0;
    if (totalBytes > MAX_BACKUP_FILE_BYTES) {
      throw new Error('Backup file exceeds maximum safe limit (150 MB).');
    }

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.length === 0) continue;
          if (processedBytes + value.length > MAX_BACKUP_FILE_BYTES) {
            throw new Error('Backup file exceeds maximum safe limit (150 MB).');
          }
          await pushChunk(value, totalBytes);
        }
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // Ignore already-released reader
        }
      }
    } else {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > MAX_BACKUP_FILE_BYTES) {
        throw new Error('Backup file exceeds maximum safe limit (150 MB).');
      }
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        await pushChunk(bytes.subarray(offset, offset + chunkSize), bytes.length);
      }
    }
  }

  const tail = decoder.flush();
  if (tail) {
    const parsedSlices = scanner.feed(stripJsonBom(tail));
    for (const item of parsedSlices) {
      const obj = JSON.parse(item.raw);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
      if (item.kind === 'member') {
        const finalMember = options.transformMember
          ? await options.transformMember(obj as Member)
          : (obj as Member);
        members.push(finalMember);
      } else {
        payments.push(obj as PaymentTransaction);
      }
    }
  }

  return scanner.finalize(members, payments);
}

/**
 * Streams a Royal Gym backup directly to a local file URI in small batches so
 * exporting 100 MB+ backups (e.g. thousands of Base64 avatars) stays under ~10 MB peak RAM.
 */
export async function streamExportBackupToLocalFile(
  destFileUri: string,
  payload: {
    version?: 3 | string;
    timestamp?: string;
    settings: GymSettings;
    members: Member[];
    payments: PaymentTransaction[];
    receiptSeq: number;
    memberSeq: number;
  },
  readAvatarBase64?: (photoUri: string) => Promise<string | null>,
  onProgress?: (progress: StreamingBackupProgress) => void
): Promise<void> {
  const file = new File(destFileUri);
  file.create({ intermediates: true, overwrite: true });
  const handle = file.open(FileMode.Truncate);

  let bytesWritten = 0;
  const writeStr = async (str: string) => {
    if (!str) return;
    const encoded = encodeUtf8(str);
    bytesWritten += encoded.length;
    await handle.writeBytes(encoded);
  };

  try {
    const isInternalEnvelope = payload.version === 3;
    const header = isInternalEnvelope
      ? `{"version":3,"timestamp":${JSON.stringify(payload.timestamp || new Date().toISOString())},` +
        `"memberCount":${payload.members.length},"paymentCount":${payload.payments.length},` +
        `"receiptSeq":${Number(payload.receiptSeq) || 1001},` +
        `"memberSeq":${Number(payload.memberSeq) || 101},` +
        `"settings":${JSON.stringify(payload.settings)},"members":[`
      : `{"app":"RoyalGym","version":"3.0","exportedAt":${JSON.stringify(new Date().toISOString())},` +
        `"memberCount":${payload.members.length},"paymentCount":${payload.payments.length},` +
        `"receiptSeq":${Number(payload.receiptSeq) || 1001},` +
        `"memberSeq":${Number(payload.memberSeq) || 101},` +
        `"settings":${JSON.stringify(payload.settings)},"members":[`;
    await writeStr(header);

    const BATCH_MEMBERS = readAvatarBase64 ? 10 : 150;
    let firstMember = true;
    for (let i = 0; i < payload.members.length; i += BATCH_MEMBERS) {
      const slice = payload.members.slice(i, i + BATCH_MEMBERS);
      const portableSlice = readAvatarBase64
        ? await Promise.all(
            slice.map(async (m) => {
              if (!m.photoUri) return m;
              const base64Uri = await readAvatarBase64(m.photoUri);
              return {
                ...m,
                photoUri: base64Uri || m.photoUri,
              };
            })
          )
        : slice;

      const serializedParts: string[] = [];
      for (const m of portableSlice) {
        serializedParts.push((firstMember ? '' : ',') + JSON.stringify(m));
        firstMember = false;
      }
      await writeStr(serializedParts.join(''));

      onProgress?.({
        phase: 'writing',
        processedBytes: bytesWritten,
        totalBytes: 0,
        membersProcessed: Math.min(payload.members.length, i + slice.length),
        paymentsProcessed: 0,
      });

      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    await writeStr('],"payments":[');

    const BATCH_PAYMENTS = 200;
    let firstPayment = true;
    for (let i = 0; i < payload.payments.length; i += BATCH_PAYMENTS) {
      const slice = payload.payments.slice(i, i + BATCH_PAYMENTS);
      const parts: string[] = [];
      for (const p of slice) {
        parts.push((firstPayment ? '' : ',') + JSON.stringify(p));
        firstPayment = false;
      }
      await writeStr(parts.join(''));

      onProgress?.({
        phase: 'writing',
        processedBytes: bytesWritten,
        totalBytes: 0,
        membersProcessed: payload.members.length,
        paymentsProcessed: Math.min(payload.payments.length, i + slice.length),
      });

      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    await writeStr(']}');
  } finally {
    try {
      handle.close();
    } catch {
      // Ignore already-closed handle
    }
  }
}

/**
 * Streams a local file to an Android SAF `content://` destination URI using 1 MB binary chunks
 * instead of loading the whole file as a UTF-16 String across the React Native bridge.
 */
export async function streamCopyFileToSafUri(
  sourceFileUri: string,
  safDestUri: string,
  onProgress?: (bytesCopied: number, totalBytes: number) => void
): Promise<void> {
  const srcHandle = new File(sourceFileUri).open(FileMode.ReadOnly);
  const dstHandle = new File(safDestUri).open(FileMode.WriteOnly);
  const totalBytes = srcHandle.size ?? 0;
  let copied = 0;

  try {
    const CHUNK = 1024 * 1024;
    while (true) {
      const buf = await srcHandle.readBytes(CHUNK);
      if (buf.length === 0) break;
      await dstHandle.writeBytes(buf);
      copied += buf.length;
      onProgress?.(copied, totalBytes);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    try {
      srcHandle.close();
    } catch {
      // Ignore close error
    }
    try {
      dstHandle.close();
    } catch {
      // Ignore close error
    }
  }
}

/**
 * Chunked text reader/writer for large internal persistent JSON files so even
 * 100 MB+ pure-text databases never pass a giant String over the RN bridge.
 */
export async function writeLargeUtf8FileChunked(fileUri: string, text: string): Promise<void> {
  const file = new File(fileUri);
  file.create({ intermediates: true, overwrite: true });
  const handle = file.open(FileMode.Truncate);
  try {
    const SLICE = 256 * 1024;
    for (let i = 0; i < text.length; i += SLICE) {
      const slice = text.slice(i, i + SLICE);
      await handle.writeBytes(encodeUtf8(slice));
      if (i + SLICE < text.length) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  } finally {
    try {
      handle.close();
    } catch {
      // Ignore close error
    }
  }
}
