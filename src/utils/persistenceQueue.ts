import { DatabaseEnvelope } from '../types';

export interface PersistenceCoordinatorDeps {
  writePrimary: (envelope: DatabaseEnvelope, forceReplace: boolean) => Promise<boolean>;
  writeFallbackFile: (envelope: DatabaseEnvelope) => Promise<boolean>;
  writeCompactAsync: (envelope: DatabaseEnvelope) => Promise<void>;
  isWebPlatform?: boolean;
  asyncSafeLimitBytes?: number;
  maxAsyncMembers?: number;
  maxAsyncPayments?: number;
  onSqliteSuccessCleanup?: (envelope: DatabaseEnvelope) => Promise<void> | void;
  onOverflowMarkerUpdate?: (hasFileBackup: boolean) => Promise<void> | void;
  onSaveFailure?: (reason: string) => void;
}

export interface EnqueueWriteOptions {
  forceReplace?: boolean;
  allowWhenReadBlocked?: boolean;
}

/**
 * Serialized, race-free database persistence coordinator:
 * - Cancels any stale pending debounced write whenever an explicit write or flush executes
 * - Verifies at least one durable target actually saved, returning boolean and firing onSaveFailure
 * - Enforces read-blocked protection unless explicitly overridden (e.g. intentional Backup Restore)
 */
export function createEnvelopePersistenceCoordinator(deps: PersistenceCoordinatorDeps) {
  const isWeb = Boolean(deps.isWebPlatform);
  const maxAsyncMembers = deps.maxAsyncMembers ?? 250;
  const maxAsyncPayments = deps.maxAsyncPayments ?? 1000;
  const asyncSafeLimit = deps.asyncSafeLimitBytes ?? 1_500_000;

  let writeChain: Promise<boolean> = Promise.resolve(true);
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingEnvelope: DatabaseEnvelope | null = null;
  let readBlocked = false;

  const cancelPendingDebounced = () => {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    pendingEnvelope = null;
  };

  const setReadBlocked = (blocked: boolean) => {
    readBlocked = blocked;
  };

  const isReadBlocked = () => readBlocked;

  const enqueueImmediate = (
    envelope: DatabaseEnvelope,
    options: EnqueueWriteOptions = {}
  ): Promise<boolean> => {
    cancelPendingDebounced();
    const { forceReplace = false, allowWhenReadBlocked = false } = options;
    if (readBlocked && !allowWhenReadBlocked) {
      return Promise.resolve(false);
    }

    const writeOp = writeChain
      .catch(() => false)
      .then(async (): Promise<boolean> => {
        if (!isWeb) {
          let wroteSqlite = false;
          try {
            wroteSqlite = await deps.writePrimary(envelope, forceReplace);
          } catch (err) {
            console.warn('Primary SQLite write threw:', err);
          }
          if (wroteSqlite) {
            await Promise.resolve(deps.onSqliteSuccessCleanup?.(envelope)).catch(() => {});
            return true;
          }
        }

        let wroteFile = false;
        try {
          wroteFile = await deps.writeFallbackFile(envelope);
        } catch (err) {
          console.warn('Fallback file write threw:', err);
        }

        const isCompactEnoughForAsync =
          isWeb ||
          (envelope.members.length <= maxAsyncMembers &&
            envelope.payments.length <= maxAsyncPayments);

        let wroteAsync = false;
        if (isCompactEnoughForAsync) {
          try {
            const serialized = JSON.stringify(envelope);
            if (isWeb || serialized.length <= asyncSafeLimit) {
              try {
                await deps.writeCompactAsync(envelope);
                wroteAsync = true;
              } catch {
                if (!wroteFile) {
                  await new Promise((resolve) => setTimeout(resolve, 100));
                  await deps.writeCompactAsync(envelope);
                  wroteAsync = true;
                }
              }
            }
          } catch (err) {
            console.warn('Compact AsyncStorage fallback failed:', err);
          }
        }

        if (wroteFile && !wroteAsync) {
          await Promise.resolve(deps.onOverflowMarkerUpdate?.(true)).catch(() => {});
        } else if (wroteFile && wroteAsync) {
          await Promise.resolve(deps.onOverflowMarkerUpdate?.(false)).catch(() => {});
        }

        const saved = wroteFile || wroteAsync;
        if (!saved) {
          deps.onSaveFailure?.(
            'Changes could not be saved to device storage. Please check available space and export a backup.'
          );
        }
        return saved;
      });

    writeChain = writeOp.catch(() => false);
    return writeOp;
  };

  const scheduleDebounced = (envelope: DatabaseEnvelope, delayMs = 120) => {
    if (readBlocked) return;
    pendingEnvelope = envelope;
    if (syncTimer) {
      clearTimeout(syncTimer);
    }
    syncTimer = setTimeout(() => {
      syncTimer = null;
      const latest = pendingEnvelope;
      pendingEnvelope = null;
      if (latest) {
        enqueueImmediate(latest).catch((err) => {
          console.warn('Auto-sync envelope write failed:', err);
        });
      }
    }, delayMs);
  };

  const flushPending = (): Promise<boolean> => {
    const latest = pendingEnvelope;
    cancelPendingDebounced();
    if (!latest) {
      return writeChain;
    }
    return enqueueImmediate(latest);
  };

  return {
    enqueueImmediate,
    scheduleDebounced,
    flushPending,
    cancelPendingDebounced,
    setReadBlocked,
    isReadBlocked,
  };
}
