import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import {
  Member,
  MemberHistoryItem,
  PaymentTransaction,
  PaymentStatus,
  GymSettings,
  GymPlanConfig,
  FinancialStats,
  PaymentReceipt,
  PaymentMode,
  GymBackupData,
  DatabaseEnvelope,
} from '../types';
import {
  formatDate,
  formatFullDate,
  formatTime,
  formatMonthYearPeriod,
  formatShortMonthYear,
  generateReceiptNumber,
  generateUniqueId,
  toLocalISODate,
  getStandardIndian10Digit,
} from '../utils/format';
import {
  migrateToV3,
  calculateNextDueDate,
  resolvePlanDurationMonths,
  parseFlexibleDate,
} from '../utils/migrations';
import { syncDueNotifications } from '../services/notificationService';
import {
  computeMemberDueStatus,
  parsePaymentDate,
  processRecurringBilling,
  calculateCustomPaymentDues,
  advancePaidCycle,
  applyRefundToMember,
  rewindDueDate,
  formatCycleValidityPeriod,
  computeEffectiveReceiptTotalFee,
  resolveAdmissionStatus,
  resolveSyncedAnchorForStoredDue,
  pruneSettledPendingHistory,
  applyWaiveToMember,
  applyWipeDueToMember,
  computeMsUntilNextLocalMidnight,
  BillingAccrualResult,
} from '../utils/billing';
import {
  computeSafeReceiptSeq,
  computeSafeMemberSeq,
} from '../utils/sequence';
import {
  calculateFinancialStats,
} from '../utils/stats';
import {
  readAvatarAsBase64DataUri,
  deleteLocalAvatarFile,
  persistBase64AvatarToFile,
  migrateLegacyAvatarToPersistentFile,
  sanitizeAvatarUri,
} from '../utils/avatarStorage';
import {
  mapInBatches,
  normalizeBackupPayload,
  sanitizeImportedSettings,
  validateBackupVersionTag,
} from '../utils/backup';
import {
  streamExportBackupToLocalFile,
  streamParseBackupFileUri,
  StreamingBackupProgress,
} from '../utils/streamingBackup';
import {
  readDatabaseEnvelopeFromSqlite,
  writeDatabaseEnvelopeToSqlite,
} from '../utils/sqliteStorage';
import { createEnvelopePersistenceCoordinator } from '../utils/persistenceQueue';

export {
  computeMemberDueStatus,
  parsePaymentDate,
  processRecurringBilling,
  calculateCustomPaymentDues,
};
export type { BillingAccrualResult };

const STORAGE_KEY_DATABASE_V3 = '@royal_gym_database_v3';
const STORAGE_KEY_DATABASE_OVERFLOW = '@royal_gym_database_v3_file_backed';
const STORAGE_KEY_MEMBERS = '@royal_gym_members_v2';
const STORAGE_KEY_PAYMENTS = '@royal_gym_payments_v2';
const STORAGE_KEY_SETTINGS = '@royal_gym_settings_v2';
const STORAGE_KEY_RECEIPT_SEQ = '@royal_gym_receipt_seq_v2';
const STORAGE_KEY_MEMBER_SEQ = '@royal_gym_member_seq_v2';
const STORAGE_KEY_SETUP_ONBOARDING_DONE = '@royal_gym_setup_onboarding_done';
const ASYNC_STORAGE_SAFE_LIMIT = 1_500_000;

const DB_FILE_URI = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}royal_gym_database_v3.json`
  : '';
const DB_TMP_FILE_URI = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}royal_gym_database_v3.tmp.json`
  : '';
const DB_PRE_RESTORE_FILE_URI = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}royal_gym_pre_restore_v3.json`
  : '';
const STORAGE_KEY_PRE_RESTORE = '@royal_gym_pre_restore_v3';

async function readDatabaseEnvelopeFromFileSafe(): Promise<DatabaseEnvelope | null> {
  if (Platform.OS === 'web' || !DB_FILE_URI) return null;
  const tryParsePath = async (uri: string): Promise<DatabaseEnvelope | null> => {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return null;

    if ((info.size ?? 0) > ASYNC_STORAGE_SAFE_LIMIT) {
      const streamed = await streamParseBackupFileUri(uri);
      return {
        version: 3,
        timestamp: streamed.exportedAt,
        settings: streamed.settings,
        members: streamed.members,
        payments: streamed.payments,
        receiptSeq: streamed.receiptSeq,
        memberSeq: streamed.memberSeq,
      };
    }

    const raw = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    const parsed = JSON.parse(raw) as DatabaseEnvelope;
    if (parsed && parsed.version === 3 && Array.isArray(parsed.members)) {
      return parsed;
    }
    return null;
  };

  try {
    const primary = await tryParsePath(DB_FILE_URI);
    if (primary) return primary;
  } catch (err) {
    console.warn('FileSystem primary DB read failed, checking backup temp:', err);
  }

  if (DB_TMP_FILE_URI) {
    try {
      return await tryParsePath(DB_TMP_FILE_URI);
    } catch (err) {
      console.warn('FileSystem temp DB read failed:', err);
    }
  }
  return null;
}

async function writeDatabaseEnvelopeAtomically(envelope: DatabaseEnvelope): Promise<boolean> {
  if (Platform.OS === 'web' || !DB_FILE_URI || !DB_TMP_FILE_URI) return false;
  try {
    // Stream envelope to temporary file first and verify non-empty before replacing primary
    await streamExportBackupToLocalFile(DB_TMP_FILE_URI, {
      version: 3,
      timestamp: envelope.timestamp,
      settings: envelope.settings,
      members: envelope.members,
      payments: envelope.payments,
      receiptSeq: envelope.receiptSeq,
      memberSeq: envelope.memberSeq,
    });
    const tmpInfo = await FileSystem.getInfoAsync(DB_TMP_FILE_URI);
    if (!tmpInfo.exists || (tmpInfo.size ?? 0) === 0) {
      throw new Error('Temp DB envelope write produced empty file');
    }
    await FileSystem.deleteAsync(DB_FILE_URI, { idempotent: true }).catch(() => {});
    await FileSystem.moveAsync({ from: DB_TMP_FILE_URI, to: DB_FILE_URI });
    return true;
  } catch (err) {
    console.warn('FileSystem streaming DB write failed:', err);
    return false;
  }
}

// Zero-default-data state as required by Architecture Rules
const INITIAL_MEMBERS: Member[] = [];
const INITIAL_PAYMENTS: PaymentTransaction[] = [];

export const DEFAULT_PLANS: GymPlanConfig[] = [
  {
    id: 'plan_1',
    name: '1 Month Plan',
    durationMonths: 1,
    fee: 500,
    badge: 'Standard',
    subtitle: 'Billed every 1 month (30 days)',
  },
  {
    id: 'plan_2',
    name: '3 Months Plan',
    durationMonths: 3,
    fee: 1400,
    badge: 'Save ₹100',
    subtitle: 'Valid for 3 months',
  },
  {
    id: 'plan_3',
    name: '12 Months Plan',
    durationMonths: 12,
    fee: 5000,
    badge: 'Best Value',
    subtitle: '365 days access',
  },
];

const INITIAL_SETTINGS: GymSettings = {
  gymName: '',
  location: '',
  gymAddress: '',
  ownerName: '',
  phone: '',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: false,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate:
    'Hello {name}, reminder from {gym} for your pending fee of {amount}. Please clear it at your earliest. Thank you!',
  plans: DEFAULT_PLANS,
};

interface GymContextType {
  members: Member[];
  payments: PaymentTransaction[];
  settings: GymSettings;
  stats: FinancialStats;
  isHydrated: boolean;
  isSessionUnlocked: boolean;
  setSessionUnlocked: (unlocked: boolean) => void;
  markMemberPaid: (memberId: string, mode?: PaymentMode) => PaymentReceipt | null;
  recordCustomPayment: (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ) => PaymentReceipt | null;
  refundPayment: (paymentIdOrReceiptNumber: string, reason?: string) => boolean;
  addMember: (
    name: string,
    phone: string,
    plan: string,
    planFee: number,
    admissionFee: number,
    initialPaid: number,
    mode?: PaymentMode,
    joiningDate?: string,
    photoUri?: string,
    discount?: number,
    recurringDiscount?: number
  ) => { member: Member; receipt: PaymentReceipt | null };
  updateMemberPhoto: (memberId: string, photoUri?: string) => void;
  updateMember: (
    memberId: string,
    updates: {
      fullName: string;
      phone: string;
      plan: string;
      planFee: number;
      planDurationMonths?: number;
      admissionFee?: number;
      discount?: number;
    }
  ) => boolean;
  deleteMember: (memberId: string, purgePayments?: boolean) => boolean;
  unarchiveMember: (memberId: string) => boolean;
  undoDeleteMember: () => boolean;
  hasDeletedMemberToUndo: boolean;
  waiveMemberFee: (memberId: string, reason?: string) => boolean;
  wipeMemberDue: (memberId: string) => Member | null;
  wipeMemberAdvance: (memberId: string) => { snapshot: Member; wipedLabel: string } | null;
  restoreMemberSnapshot: (snapshot: Member) => boolean;
  toggleMemberAbsent: (memberId: string) => boolean;
  exportBackup: () => Promise<GymBackupData>;
  exportBackupToFile: (
    destFileUri: string,
    onProgress?: (progress: StreamingBackupProgress) => void
  ) => Promise<void>;
  restoreBackup: (backup: GymBackupData) => Promise<boolean>;
  restoreBackupFromFile: (
    fileUri: string,
    onProgress?: (progress: StreamingBackupProgress) => void
  ) => Promise<{ membersCount: number; paymentsCount: number }>;
  updateSettings: (newSettings: Partial<GymSettings>) => void;
  refreshLedger: () => void;
  storageWarning: { title: string; message: string; type: 'warning' | 'error' } | null;
  clearStorageWarning: () => void;
}

const GymContext = createContext<GymContextType | null>(null);

export const GymProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [members, setMembers] = useState<Member[]>(INITIAL_MEMBERS);
  const [payments, setPayments] = useState<PaymentTransaction[]>(INITIAL_PAYMENTS);
  const [settings, setSettings] = useState<GymSettings>(INITIAL_SETTINGS);
  const [deletedBackup, setDeletedBackup] = useState<{
    member: Member;
    index: number;
    purgedPayments: PaymentTransaction[];
  } | null>(null);
  const [receiptSeq, setReceiptSeq] = useState(1001);
  const [memberSeq, setMemberSeq] = useState(101);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSessionUnlocked, setSessionUnlocked] = useState(Platform.OS === 'web');
  const [refreshTick, setRefreshTick] = useState(0);
  const [storageWarning, setStorageWarning] = useState<{
    title: string;
    message: string;
    type: 'warning' | 'error';
  } | null>(null);

  const receiptSeqRef = useRef(1001);
  const memberSeqRef = useRef(101);
  const membersRef = useRef<Member[]>(INITIAL_MEMBERS);
  const paymentsRef = useRef<PaymentTransaction[]>(INITIAL_PAYMENTS);
  const settingsRef = useRef<GymSettings>(INITIAL_SETTINGS);
  const skipNextAutoSyncRef = useRef(false);
  const storageReadBlockedRef = useRef(false);
  const lastNotificationSigRef = useRef<string>('');
  const clearStorageWarning = useCallback(() => setStorageWarning(null), []);

  const persistenceCoordinatorRef = useRef<ReturnType<
    typeof createEnvelopePersistenceCoordinator
  > | null>(null);
  const getPersistenceCoordinator = useCallback(() => {
    if (persistenceCoordinatorRef.current == null) {
      persistenceCoordinatorRef.current = createEnvelopePersistenceCoordinator({
        isWebPlatform: Platform.OS === 'web',
        asyncSafeLimitBytes: ASYNC_STORAGE_SAFE_LIMIT,
        writePrimary: writeDatabaseEnvelopeToSqlite,
        writeFallbackFile: writeDatabaseEnvelopeAtomically,
        writeCompactAsync: async (env) => {
          await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(env));
        },
        onSqliteSuccessCleanup: async (env) => {
          if (env.members.length > 250 || env.payments.length > 1000) {
            await AsyncStorage.removeItem(STORAGE_KEY_DATABASE_V3).catch(() => {});
            await AsyncStorage.setItem(STORAGE_KEY_DATABASE_OVERFLOW, 'true').catch(() => {});
          }
        },
        onOverflowMarkerUpdate: async (onlyFileBacked) => {
          if (onlyFileBacked) {
            await AsyncStorage.removeItem(STORAGE_KEY_DATABASE_V3).catch(() => {});
            await AsyncStorage.setItem(STORAGE_KEY_DATABASE_OVERFLOW, 'true').catch(() => {});
          } else {
            await AsyncStorage.removeItem(STORAGE_KEY_DATABASE_OVERFLOW).catch(() => {});
          }
        },
        onSaveFailure: (reason) => {
          setStorageWarning({
            title: 'Storage Save Failed',
            message: reason,
            type: 'error',
          });
        },
      });
    }
    return persistenceCoordinatorRef.current;
  }, []);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    paymentsRef.current = payments;
  }, [payments]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    receiptSeqRef.current = receiptSeq;
  }, [receiptSeq]);

  useEffect(() => {
    memberSeqRef.current = memberSeq;
  }, [memberSeq]);

  const enqueueEnvelopeWrite = useCallback(
    (
      envelope: DatabaseEnvelope,
      forceReplace = false,
      allowWhenReadBlocked = false
    ): Promise<boolean> => {
      const coordinator = getPersistenceCoordinator();
      coordinator.setReadBlocked(storageReadBlockedRef.current);
      return coordinator.enqueueImmediate(envelope, {
        forceReplace,
        allowWhenReadBlocked,
      });
    },
    [getPersistenceCoordinator]
  );

  const getGymPrefix = (name?: string): string => {
    if (!name || !name.trim()) return 'RG';
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
    return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  };

  const reserveReceiptNumber = (): string => {
    const current = receiptSeqRef.current;
    receiptSeqRef.current = current + 1;
    setReceiptSeq(current + 1);
    return generateReceiptNumber(current, getGymPrefix(settings.gymName));
  };

  const reserveMemberId = (): string => {
    const current = memberSeqRef.current;
    memberSeqRef.current = current + 1;
    setMemberSeq(current + 1);
    return `M-${current}`;
  };

  // Load from persistent SQLite / file storage / local AsyncStorage on initial launch
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        let sqliteRes = await readDatabaseEnvelopeFromSqlite();
        if (sqliteRes.status === 'error') {
          await new Promise((resolve) => setTimeout(resolve, 120));
          sqliteRes = await readDatabaseEnvelopeFromSqlite();
        }

        if (sqliteRes.status === 'error') {
          storageReadBlockedRef.current = true;
          if (isMounted) {
            setStorageWarning({
              title: 'Database Read Interrupted',
              message:
                'Royal Gym could not safely read local storage on launch. Auto-save is paused to protect existing records. Restart the app or restore a backup if needed.',
              type: 'error',
            });
          }
          return;
        }

        const sqliteEnv = sqliteRes.status === 'ok' ? sqliteRes.envelope : null;
        if (
          sqliteRes.status === 'ok' &&
          (sqliteRes.skippedMemberRows > 0 ||
            sqliteRes.skippedPaymentRows > 0 ||
            sqliteRes.settingsCorrupt) &&
          isMounted
        ) {
          setStorageWarning({
            title: 'Partial Data Recovery Notice',
            message: `${sqliteRes.skippedMemberRows} member and ${sqliteRes.skippedPaymentRows} payment row(s) could not be parsed cleanly. Valid data was loaded safely.`,
            type: 'warning',
          });
        }

        const [
          fileEnv,
          storedEnvelope,
          storedMembers,
          storedPayments,
          storedSettings,
          storedReceiptSeq,
          storedMemberSeq,
        ] = sqliteEnv
          ? [null, null, null, null, null, null, null]
          : await Promise.all([
              readDatabaseEnvelopeFromFileSafe().catch(() => null),
              AsyncStorage.getItem(STORAGE_KEY_DATABASE_V3).catch(() => null),
              AsyncStorage.getItem(STORAGE_KEY_MEMBERS).catch(() => null),
              AsyncStorage.getItem(STORAGE_KEY_PAYMENTS).catch(() => null),
              AsyncStorage.getItem(STORAGE_KEY_SETTINGS).catch(() => null),
              AsyncStorage.getItem(STORAGE_KEY_RECEIPT_SEQ).catch(() => null),
              AsyncStorage.getItem(STORAGE_KEY_MEMBER_SEQ).catch(() => null),
            ]);

        let rawMembers = INITIAL_MEMBERS;
        let rawPayments = INITIAL_PAYMENTS;
        let rawSettings = INITIAL_SETTINGS;
        let rawReceiptSeq = 1001;
        let rawMemberSeq = 101;
        let loadedFromEnvelope = false;
        let loadedFromSqlite = false;

        const parseValidEnvelope = (rawStr: string | null): DatabaseEnvelope | null => {
          if (!rawStr) return null;
          try {
            const parsed = JSON.parse(rawStr) as DatabaseEnvelope;
            if (parsed && parsed.version === 3 && Array.isArray(parsed.members)) {
              return parsed;
            }
          } catch (err) {
            console.warn('Failed to parse database envelope:', err);
          }
          return null;
        };

        const asyncEnv = parseValidEnvelope(storedEnvelope);

        let chosenEnvelope: DatabaseEnvelope | null = null;
        if (sqliteEnv) {
          chosenEnvelope = sqliteEnv;
          loadedFromSqlite = true;
        } else if (fileEnv && asyncEnv) {
          const fileTs = Date.parse(fileEnv.timestamp || '');
          const asyncTs = Date.parse(asyncEnv.timestamp || '');
          if (!Number.isNaN(asyncTs) && (Number.isNaN(fileTs) || asyncTs > fileTs)) {
            chosenEnvelope = asyncEnv;
          } else {
            chosenEnvelope = fileEnv;
          }
        } else if (fileEnv) {
          chosenEnvelope = fileEnv;
        } else if (asyncEnv) {
          chosenEnvelope = asyncEnv;
        }

        if (chosenEnvelope) {
          loadedFromEnvelope = true;
          rawMembers = chosenEnvelope.members;
          rawPayments = Array.isArray(chosenEnvelope.payments) ? chosenEnvelope.payments : [];
          if (chosenEnvelope.settings && typeof chosenEnvelope.settings === 'object') {
            rawSettings = {
              ...INITIAL_SETTINGS,
              ...chosenEnvelope.settings,
              plans:
                Array.isArray(chosenEnvelope.settings.plans) && chosenEnvelope.settings.plans.length > 0
                  ? chosenEnvelope.settings.plans
                  : DEFAULT_PLANS,
            };
          }
          if (typeof chosenEnvelope.receiptSeq === 'number' && chosenEnvelope.receiptSeq > 0) {
            rawReceiptSeq = chosenEnvelope.receiptSeq;
          }
          if (typeof chosenEnvelope.memberSeq === 'number' && chosenEnvelope.memberSeq > 0) {
            rawMemberSeq = chosenEnvelope.memberSeq;
          }
        }

        if (!loadedFromEnvelope) {
          // Fallback legacy migration from v2 keys (isolated try/catch per key)
          if (storedMembers) {
            try {
              const parsed = JSON.parse(storedMembers);
              if (Array.isArray(parsed)) rawMembers = parsed;
            } catch (err) {
              console.warn('Failed to parse legacy storedMembers:', err);
            }
          }
          if (storedPayments) {
            try {
              const parsedP = JSON.parse(storedPayments);
              if (Array.isArray(parsedP)) rawPayments = parsedP;
            } catch (err) {
              console.warn('Failed to parse legacy storedPayments:', err);
            }
          }
          if (storedSettings) {
            try {
              const parsed = JSON.parse(storedSettings);
              if (parsed && typeof parsed === 'object') {
                rawSettings = {
                  ...INITIAL_SETTINGS,
                  ...parsed,
                  plans:
                    parsed.plans && Array.isArray(parsed.plans) && parsed.plans.length > 0
                      ? parsed.plans
                      : DEFAULT_PLANS,
                };
              }
            } catch (err) {
              console.warn('Failed to parse legacy storedSettings:', err);
            }
          }
          if (storedReceiptSeq) {
            const num = parseInt(storedReceiptSeq, 10);
            if (!isNaN(num) && num > 0) rawReceiptSeq = num;
          }
          if (storedMemberSeq) {
            const num = parseInt(storedMemberSeq, 10);
            if (!isNaN(num) && num > 0) rawMemberSeq = num;
          }
        }

        const migrated = migrateToV3({
          members: rawMembers,
          payments: rawPayments,
          settings: rawSettings,
        });

        const safeReceiptSeq = computeSafeReceiptSeq(rawReceiptSeq, migrated.payments);
        const safeMemberSeq = computeSafeMemberSeq(rawMemberSeq, migrated.members);

        receiptSeqRef.current = safeReceiptSeq;
        setReceiptSeq(safeReceiptSeq);
        memberSeqRef.current = safeMemberSeq;
        setMemberSeq(safeMemberSeq);

        const { updatedMembers, newTransactions } = processRecurringBilling(
          migrated.members,
          rawSettings,
          () => {
            const cur = receiptSeqRef.current;
            receiptSeqRef.current = cur + 1;
            setReceiptSeq(cur + 1);
            return generateReceiptNumber(cur, getGymPrefix(rawSettings.gymName));
          }
        );

        const finalPayments =
          newTransactions.length > 0
            ? [...newTransactions, ...migrated.payments]
            : migrated.payments;

        let hasAvatarMigration = false;
        const finalMembers = await mapInBatches(updatedMembers, 10, async (m) => {
          if (!m.photoUri) return m;
          const migratedPhoto = await migrateLegacyAvatarToPersistentFile(m.photoUri);
          if (migratedPhoto !== m.photoUri) {
            hasAvatarMigration = true;
            return { ...m, photoUri: migratedPhoto };
          }
          return m;
        });

        const hasBillingRollover =
          updatedMembers !== migrated.members || newTransactions.length > 0;
        const needsSqliteMigration = Platform.OS !== 'web' && !loadedFromSqlite;

        if (isMounted) {
          setMembers(finalMembers);
          setPayments(finalPayments);
          setSettings(rawSettings);
        }

        // Persist immediately on first launch, after rollover / avatar / schema migration, or when migrating JSON/AsyncStorage into SQLite
        const hasSkippedSqliteRows =
          sqliteRes.status === 'ok' &&
          (sqliteRes.skippedMemberRows > 0 || sqliteRes.skippedPaymentRows > 0);

        if (
          !loadedFromEnvelope ||
          hasBillingRollover ||
          hasAvatarMigration ||
          needsSqliteMigration ||
          migrated.didHealLegacyData
        ) {
          const initialEnvelope: DatabaseEnvelope = {
            version: 3,
            timestamp: new Date().toISOString(),
            settings: rawSettings,
            members: finalMembers,
            payments: finalPayments,
            receiptSeq: receiptSeqRef.current,
            memberSeq: safeMemberSeq,
          };
          await enqueueEnvelopeWrite(
            initialEnvelope,
            !hasSkippedSqliteRows && (needsSqliteMigration || Boolean(migrated.didHealLegacyData))
          );
        }
      } catch (err) {
        storageReadBlockedRef.current = true;
        console.warn('Database hydration failed:', err);
        if (isMounted) {
          setStorageWarning({
            title: 'Database Load Error',
            message:
              'Startup encountered a storage read error. Auto-save was paused so existing data is not overwritten.',
            type: 'error',
          });
        }
      } finally {
        if (isMounted) {
          setIsHydrated(true);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [enqueueEnvelopeWrite]);

  // Debounced background writes to FileSystem / AsyncStorage (prevents blocking UI thread on large datasets)
  const isFirstSyncRef = useRef(true);
  useEffect(() => {
    if (!isHydrated) return;
    if (isFirstSyncRef.current) {
      isFirstSyncRef.current = false;
      return;
    }
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings,
      members,
      payments,
      receiptSeq: Math.max(receiptSeq, receiptSeqRef.current),
      memberSeq: Math.max(memberSeq, memberSeqRef.current),
    };
    const coordinator = getPersistenceCoordinator();
    coordinator.setReadBlocked(storageReadBlockedRef.current);
    coordinator.scheduleDebounced(envelope, 120);
  }, [members, payments, settings, receiptSeq, memberSeq, isHydrated, enqueueEnvelopeWrite, getPersistenceCoordinator]);

  useEffect(() => {
    return () => {
      getPersistenceCoordinator().flushPending().catch(() => {});
    };
  }, [enqueueEnvelopeWrite, getPersistenceCoordinator]);

  // Dynamically computed members with identity preservation (keeps React.memo list rows fast)
  const computedMembers = useMemo(() => {
    const referenceDate = refreshTick >= 0 ? new Date() : new Date();
    let changed = false;
    const next = members.map((m) => {
      const computed = computeMemberDueStatus(m, settings, referenceDate);
      if (
        m.status === computed.status &&
        m.dueAmount === computed.dueAmount &&
        m.dueStatusText === computed.dueStatusText
      ) {
        return m;
      }
      changed = true;
      return {
        ...m,
        status: computed.status,
        dueAmount: computed.dueAmount,
        dueStatusText: computed.dueStatusText,
      };
    });
    return changed ? next : members;
  }, [members, settings, refreshTick]);

  // Dynamically computed gym financial stats
  const stats = useMemo(() => {
    const referenceDate = refreshTick >= 0 ? new Date() : new Date();
    return calculateFinancialStats(computedMembers, payments, referenceDate);
  }, [computedMembers, payments, refreshTick]);

  // Debounced & deduplicated notification reminder sync
  useEffect(() => {
    if (!isHydrated) return;

    let dueCount = 0;
    let dueSum = 0;
    const previewNames: string[] = [];
    for (let i = 0; i < computedMembers.length; i++) {
      const m = computedMembers[i];
      if (
        !m.isArchived &&
        (!settings.absentMonthPolicy || !m.isAbsent) &&
        m.status !== 'PAID' &&
        m.dueAmount > 0
      ) {
        dueCount++;
        dueSum += m.dueAmount;
        if (previewNames.length < 2) previewNames.push(m.fullName);
      }
    }

    const sig = `${Boolean(settings.notificationReminders)}|${settings.dailySummaryTime}|${settings.gymName}|${Boolean(settings.absentMonthPolicy)}|${dueCount}|${dueSum}|${previewNames.join(',')}`;
    if (sig === lastNotificationSigRef.current) return;

    const timer = setTimeout(() => {
      lastNotificationSigRef.current = sig;
      syncDueNotifications(
        computedMembers,
        settings.notificationReminders,
        settings.dailySummaryTime,
        settings.gymName,
        settings.absentMonthPolicy
      ).catch((err) => console.warn('[Notifications] sync failed:', err));
    }, 800);
    return () => clearTimeout(timer);
  }, [computedMembers, settings, isHydrated]);

  const runLiveBillingCheck = useCallback(() => {
    const currentMembers = membersRef.current;
    const currentSettings = settingsRef.current;
    const { updatedMembers, newTransactions } = processRecurringBilling(
      currentMembers,
      currentSettings,
      () => {
        const cur = receiptSeqRef.current;
        receiptSeqRef.current = cur + 1;
        setReceiptSeq(cur + 1);
        return generateReceiptNumber(cur, getGymPrefix(currentSettings.gymName));
      }
    );
    if (updatedMembers !== currentMembers) {
      membersRef.current = updatedMembers;
      setMembers(updatedMembers);
    }
    if (newTransactions.length > 0) {
      setPayments((prev) => [...newTransactions, ...prev]);
    }
  }, []);

  const lastKnownDateIsoRef = useRef<string>(toLocalISODate(new Date()));

  const refreshLedger = useCallback(() => {
    if (!isHydrated) return;
    lastKnownDateIsoRef.current = toLocalISODate(new Date());
    runLiveBillingCheck();
    setRefreshTick((t) => t + 1);
  }, [isHydrated, runLiveBillingCheck]);

  // Active AppState recurring billing re-check + background pending-write flush
  useEffect(() => {
    if (!isHydrated) return;
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        const currentIso = toLocalISODate(new Date());
        runLiveBillingCheck();
        if (currentIso !== lastKnownDateIsoRef.current) {
          lastKnownDateIsoRef.current = currentIso;
          setRefreshTick((t) => t + 1);
        }
      } else if (nextAppState === 'background' || nextAppState === 'inactive') {
        getPersistenceCoordinator().flushPending().catch(() => {});
      }
    });
    return () => subscription.remove();
  }, [isHydrated, runLiveBillingCheck, enqueueEnvelopeWrite, getPersistenceCoordinator]);

  // Automatic local-midnight rollover refresh so badges update if app stays open overnight
  useEffect(() => {
    if (!isHydrated) return;
    let midnightTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextMidnightRefresh = () => {
      const delayMs = computeMsUntilNextLocalMidnight(new Date());
      midnightTimer = setTimeout(() => {
        lastKnownDateIsoRef.current = toLocalISODate(new Date());
        runLiveBillingCheck();
        setRefreshTick((t) => t + 1);
        scheduleNextMidnightRefresh();
      }, delayMs);
    };

    scheduleNextMidnightRefresh();
    return () => {
      if (midnightTimer) {
        clearTimeout(midnightTimer);
        midnightTimer = null;
      }
    };
  }, [isHydrated, runLiveBillingCheck]);

  // Mark Member Paid (Fixes double nextDueDate advancement & double advanceCredit deduction)
  const markMemberPaid = (memberId: string, mode: PaymentMode = 'UPI'): PaymentReceipt | null => {
    const targetMember = members.find((m) => m.id === memberId);
    if (!targetMember) return null;

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
    const timeStr = formatTime(now);
    const currentPeriod = formatMonthYearPeriod(now);
    const currentPeriodLabel = formatShortMonthYear(now);

    const existingAdvance = Math.max(0, Number(targetMember.advanceCredit || 0));
    const planFee = Number(targetMember.planFee || settings.monthlyFee || 500);
    const discount = typeof targetMember.discount === 'number' && targetMember.discount > 0 ? targetMember.discount : 0;
    const netPlanCharge = Math.max(0, planFee - discount);
    const storedDue = Math.max(0, Number(targetMember.dueAmount || 0));

    const isFrozen = Boolean(settings.absentMonthPolicy && targetMember.isAbsent);
    const preFreezeDue = isFrozen
      ? (typeof targetMember.pausedDueAmount === 'number' ? targetMember.pausedDueAmount : storedDue)
      : storedDue;

    const grossRequired = isFrozen ? preFreezeDue : (storedDue > 0 ? storedDue : netPlanCharge);
    const paymentAmount = Math.max(0, grossRequired - existingAdvance);
    const remainingAdvance = Math.max(0, existingAdvance - grossRequired);
    const receiptNum = paymentAmount > 0 ? reserveReceiptNumber() : undefined;
    // Advance-credit settlements collect nothing, so they must not burn a receipt
    // number — but each still needs its own reference, not one shared placeholder.
    const settlementRef =
      receiptNum || `ADV-${targetMember.id}-${Date.now().toString(36).toUpperCase()}`;

    const durationMonths = resolvePlanDurationMonths(
      targetMember.plan,
      settings,
      targetMember.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(
      targetMember.joinedDate || targetMember.billingStartDate
    );
    const preferredDay =
      !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

    // Only advance nextDueDate if it was NOT already advanced when accruing `storedDue`,
    // and only by the single cycle this payment settles: jumping to the first future
    // date gifted every elapsed cycle it stepped over (e.g. after a refund rewound the
    // anchor into the past). Stale arrears stay billable by processRecurringBilling.
    // Also do NOT advance cycle for absent members whose billing is frozen.
    let nextDueStr = targetMember.nextDueDate;
    let billedPeriod = currentPeriod;
    const wasAlreadyAdvancedForAccruedDue =
      storedDue > 0 && Boolean(targetMember.nextDueDate && targetMember.nextDueDate > todayIso);

    if (!wasAlreadyAdvancedForAccruedDue && !isFrozen) {
      const baseAnchor = resolveSyncedAnchorForStoredDue({
        baseAnchor: targetMember.nextDueDate || todayIso,
        storedDue,
        netPlanCharge,
        admissionStatus: targetMember.admissionStatus,
        admissionFee: targetMember.admissionFee,
        totalPaid: targetMember.totalPaid,
        durationMonths,
        dueDatePolicy: settings.dueDatePolicy,
        preferredDay,
      });

      const advancedCycle = advancePaidCycle({
        nextDueDate: baseAnchor,
        todayIso,
        durationMonths,
        dueDatePolicy: settings.dueDatePolicy,
        preferredDay,
        currentPeriod,
      });
      nextDueStr = advancedCycle.nextDueDate;
      billedPeriod = advancedCycle.billedPeriod;
    } else if (wasAlreadyAdvancedForAccruedDue && !isFrozen && targetMember.nextDueDate) {
      const settledCycleStartIso = rewindDueDate(targetMember.nextDueDate, durationMonths);
      if (settledCycleStartIso) {
        const parsedCycleStart = parseFlexibleDate(settledCycleStartIso);
        if (!isNaN(parsedCycleStart.getTime())) {
          billedPeriod = formatMonthYearPeriod(parsedCycleStart);
        }
      }
    }

    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: currentPeriod,
      date: fullDateStr,
      status: 'Cleared',
      details: isFrozen
        ? (preFreezeDue > 0 ? 'Pre-freeze dues cleared' : 'Membership fees paused (Absent)')
        : `${targetMember.plan} fee cleared`,
      amount: paymentAmount,
      receiptNumber: settlementRef,
      mode,
      totalFee: grossRequired,
      remainingBalance: 0,
      planName: targetMember.plan,
    };

    const newPayment: PaymentTransaction = {
      id: generateUniqueId('TXN'),
      receiptNumber: settlementRef,
      memberId: targetMember.id,
      memberName: targetMember.fullName,
      memberPhone: targetMember.phone,
      memberInitials: targetMember.initials,
      amount: paymentAmount,
      totalFee: grossRequired,
      mode,
      planName: targetMember.plan,
      periodLabel: currentPeriodLabel,
      dateGroup: 'TODAY',
      dateStr: fullDateStr,
      time: timeStr,
      status: 'Completed',
      remainingBalance: 0,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
      previousNextDueDate: targetMember.nextDueDate,
      previousLastBilledPeriod: targetMember.lastBilledPeriod,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const newTotalPaid = Number(m.totalPaid || 0) + paymentAmount;
        const isAdmissionPaid = resolveAdmissionStatus({
          currentStatus: m.admissionStatus,
          admissionFee: m.admissionFee,
          totalPaid: newTotalPaid,
          remainingDue: 0,
          netPlanFee: netPlanCharge,
        });

        return {
          ...m,
          status: 'PAID',
          dueAmount: 0,
          dueStatusText: isFrozen
            ? 'Absent (Fee Paused by Policy)'
            : remainingAdvance > 0
            ? `Advance: ₹${remainingAdvance}`
            : 'Fees Cleared',
          totalPaid: newTotalPaid,
          admissionStatus: isAdmissionPaid,
          nextDueDate: nextDueStr,
          lastBilledPeriod: billedPeriod,
          advanceCredit: remainingAdvance > 0 ? remainingAdvance : undefined,
          pausedDueAmount: isFrozen ? undefined : m.pausedDueAmount,
          isAbsent: m.isAbsent,
          absentFrom: m.absentFrom,
          absentUntil: m.absentUntil,
          updatedAt: now.toISOString(),
          history: [historyItem, ...pruneSettledPendingHistory(m.history, 0, currentPeriod)],
        };
      })
    );

    if (paymentAmount > 0) {
      setPayments((prev) => [newPayment, ...prev]);
    }

    const validityPeriod = formatCycleValidityPeriod(
      nextDueStr,
      durationMonths,
      targetMember.billingStartDate || targetMember.joinedDate
    );

    return {
      receiptNumber: settlementRef,
      date: fullDateStr,
      time: timeStr,
      memberName: targetMember.fullName,
      phone: targetMember.phone,
      memberId: targetMember.id,
      amount: paymentAmount,
      totalFee: grossRequired,
      mode,
      plan: targetMember.plan,
      periodLabel: currentPeriodLabel,
      validityPeriod,
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location,
      remainingDue: 0,
    };
  };

  // Record Custom / Partial / Overpayment
  const recordCustomPayment = (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ): PaymentReceipt | null => {
    if (amount <= 0) return null;
    const targetMember = members.find((m) => m.id === memberId);
    if (!targetMember) return null;

    const computed = computeMemberDueStatus(targetMember, settings);
    const existingAdvance = Math.max(0, Number(targetMember.advanceCredit || 0));
    const storedDue = Math.max(0, Number(targetMember.dueAmount || 0));
    const planFee = Number(targetMember.planFee || settings.monthlyFee || 500);
    const discount =
      typeof targetMember.discount === 'number' && targetMember.discount > 0
        ? targetMember.discount
        : 0;
    const netPlanCharge = Math.max(0, planFee - discount);

    // Since `computed.dueAmount` already subtracts `existingAdvance` against `storedDue` or `netPlanCharge`,
    // calculate only the unconsumed portion of `existingAdvance` so it is never kept twice.
    const grossChargeConsumedAgainstAdvance =
      storedDue > 0 ? storedDue : computed.dueAmount > 0 ? netPlanCharge : 0;
    const unconsumedAdvance = Math.max(0, existingAdvance - grossChargeConsumedAgainstAdvance);

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
    const timeStr = formatTime(now);
    const receiptNum = reserveReceiptNumber();
    const currentPeriod = formatMonthYearPeriod(now);
    const currentPeriodLabel = formatShortMonthYear(now);

    const durationMonths = resolvePlanDurationMonths(
      targetMember.plan,
      settings,
      targetMember.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(
      targetMember.joinedDate || targetMember.billingStartDate
    );
    const preferredDay =
      !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

    let nextDueStr = targetMember.nextDueDate;
    let finalRemainingDue = 0;
    let finalAdvance = 0;
    let finalStatus: PaymentStatus = 'PAID';
    let finalDueStatusText = 'Fees Cleared';
    let finalBilledPeriod = currentPeriod;

    const isFrozen = Boolean(settings.absentMonthPolicy && targetMember.isAbsent);
    const preFreezeDue = isFrozen
      ? (typeof targetMember.pausedDueAmount === 'number' ? targetMember.pausedDueAmount : storedDue)
      : 0;

    if (isFrozen) {
      if (preFreezeDue > 0) {
        if (amount >= preFreezeDue) {
          finalRemainingDue = 0;
          finalStatus = 'PAID';
          finalAdvance = amount - preFreezeDue + unconsumedAdvance;
          finalDueStatusText = finalAdvance > 0 ? `Advance: ₹${finalAdvance}` : 'Absent (Fee Paused by Policy)';
          nextDueStr = targetMember.nextDueDate;
        } else {
          finalRemainingDue = preFreezeDue - amount;
          finalAdvance = 0;
          finalStatus = 'PARTIAL';
          finalDueStatusText = `₹${finalRemainingDue} remaining`;
          nextDueStr = targetMember.nextDueDate;
        }
      } else {
        finalRemainingDue = 0;
        finalStatus = 'PAID';
        finalAdvance = amount + unconsumedAdvance;
        finalDueStatusText = finalAdvance > 0 ? `Advance: ₹${finalAdvance}` : 'Absent (Fee Paused by Policy)';
        nextDueStr = targetMember.nextDueDate;
      }
    } else if (computed.dueAmount > 0) {
      if (amount >= computed.dueAmount) {
        finalRemainingDue = 0;
        finalStatus = 'PAID';
        const wasAlreadyAdvancedForAccruedDue =
          storedDue > 0 && Boolean(targetMember.nextDueDate && targetMember.nextDueDate > todayIso);
        let cursor = targetMember.nextDueDate || todayIso;
        if (!wasAlreadyAdvancedForAccruedDue) {
          const baseAnchor = resolveSyncedAnchorForStoredDue({
            baseAnchor: targetMember.nextDueDate || todayIso,
            storedDue,
            netPlanCharge,
            admissionStatus: targetMember.admissionStatus,
            admissionFee: targetMember.admissionFee,
            totalPaid: targetMember.totalPaid,
            durationMonths,
            dueDatePolicy: settings.dueDatePolicy,
            preferredDay,
          });

          const advancedCycle = advancePaidCycle({
            nextDueDate: baseAnchor,
            todayIso,
            durationMonths,
            dueDatePolicy: settings.dueDatePolicy,
            preferredDay,
            currentPeriod,
          });
          cursor = advancedCycle.nextDueDate;
          finalBilledPeriod = advancedCycle.billedPeriod;
        } else if (targetMember.nextDueDate) {
          const settledCycleStartIso = rewindDueDate(targetMember.nextDueDate, durationMonths);
          if (settledCycleStartIso) {
            const parsedCycleStart = parseFlexibleDate(settledCycleStartIso);
            if (!isNaN(parsedCycleStart.getTime())) {
              finalBilledPeriod = formatMonthYearPeriod(parsedCycleStart);
            }
          }
        }

        const excess = amount - computed.dueAmount;
        if (netPlanCharge > 0 && excess >= netPlanCharge) {
          const extraCycles = Math.floor(excess / netPlanCharge);
          for (let i = 0; i < extraCycles; i++) {
            cursor = calculateNextDueDate(
              cursor,
              durationMonths,
              settings.dueDatePolicy,
              preferredDay
            );
          }
          const lastCoveredStartIso = rewindDueDate(cursor, durationMonths);
          if (lastCoveredStartIso) {
            const parsedCovered = parseFlexibleDate(lastCoveredStartIso);
            if (!isNaN(parsedCovered.getTime())) {
              finalBilledPeriod = formatMonthYearPeriod(parsedCovered);
            }
          }
          finalAdvance = excess % netPlanCharge;
        } else {
          finalAdvance = excess;
        }
        nextDueStr = cursor;
        finalDueStatusText = finalAdvance > 0 ? `Advance: ₹${finalAdvance}` : 'Fees Cleared';
      } else {
        finalRemainingDue = computed.dueAmount - amount;
        finalAdvance = 0;
        finalStatus = 'PARTIAL';
        finalDueStatusText = `₹${finalRemainingDue} remaining`;

        // If the anchor has NOT already been stepped into the future by accrual,
        // advance it so recurring billing does not re-bill the covered cycle(s).
        // If storedDue already accounted for multiple cycles behind the anchor, align
        // past those stored cycles so accrual doesn't double-charge past arrears.
        const wasAlreadyAdvancedForAccruedDue =
          storedDue > 0 && Boolean(targetMember.nextDueDate && targetMember.nextDueDate > todayIso);

        if (!wasAlreadyAdvancedForAccruedDue) {
          const baseAnchor = resolveSyncedAnchorForStoredDue({
            baseAnchor: targetMember.nextDueDate || todayIso,
            storedDue,
            netPlanCharge,
            admissionStatus: targetMember.admissionStatus,
            admissionFee: targetMember.admissionFee,
            totalPaid: targetMember.totalPaid,
            durationMonths,
            dueDatePolicy: settings.dueDatePolicy,
            preferredDay,
          });

          const advancedCycle = advancePaidCycle({
            nextDueDate: baseAnchor,
            todayIso,
            durationMonths,
            dueDatePolicy: settings.dueDatePolicy,
            preferredDay,
            currentPeriod,
          });
          nextDueStr = advancedCycle.nextDueDate;
          finalBilledPeriod = advancedCycle.billedPeriod;
        } else {
          nextDueStr = targetMember.nextDueDate;
          if (targetMember.nextDueDate) {
            const settledCycleStartIso = rewindDueDate(targetMember.nextDueDate, durationMonths);
            if (settledCycleStartIso) {
              const parsedCycleStart = parseFlexibleDate(settledCycleStartIso);
              if (!isNaN(parsedCycleStart.getTime())) {
                finalBilledPeriod = formatMonthYearPeriod(parsedCycleStart);
              }
            }
          }
        }
      }
    } else {
      // Member has NO active dues (computed.dueAmount === 0).
      // Payment is an ADVANCE payment for future cycle(s)!
      finalRemainingDue = 0;
      finalStatus = 'PAID';
      const totalAvailable = amount + unconsumedAdvance;
      let cursor = targetMember.nextDueDate || todayIso;

      if (netPlanCharge > 0 && totalAvailable >= netPlanCharge) {
        const cyclesCovered = Math.floor(totalAvailable / netPlanCharge);
        for (let i = 0; i < cyclesCovered; i++) {
          cursor = calculateNextDueDate(
            cursor,
            durationMonths,
            settings.dueDatePolicy,
            preferredDay
          );
        }
        finalAdvance = totalAvailable % netPlanCharge;
        nextDueStr = cursor;
      } else {
        finalAdvance = totalAvailable;
      }
      finalDueStatusText = finalAdvance > 0 ? `Advance: ₹${finalAdvance}` : 'Fees Cleared';
    }

    const status: 'Cleared' | 'Partial' = finalRemainingDue === 0 ? 'Cleared' : 'Partial';
    const effectiveTotalFee = computeEffectiveReceiptTotalFee(
      storedDue,
      computed.dueAmount,
      netPlanCharge,
      amount
    );

    const defaultDetails =
      computed.dueAmount === 0
        ? `${targetMember.plan} advance payment recorded`
        : status === 'Cleared'
        ? `${targetMember.plan} fee settled`
        : 'Partial payment recorded';

    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: currentPeriod,
      date: fullDateStr,
      status,
      details: note || defaultDetails,
      amount,
      receiptNumber: receiptNum,
      mode,
      totalFee: effectiveTotalFee,
      remainingBalance: finalRemainingDue,
      planName: targetMember.plan,
    };

    const newPayment: PaymentTransaction = {
      id: generateUniqueId('TXN'),
      receiptNumber: receiptNum,
      memberId: targetMember.id,
      memberName: targetMember.fullName,
      memberPhone: targetMember.phone,
      memberInitials: targetMember.initials,
      amount,
      totalFee: effectiveTotalFee,
      mode,
      planName: targetMember.plan,
      periodLabel: currentPeriodLabel,
      dateGroup: 'TODAY',
      dateStr: fullDateStr,
      time: timeStr,
      status: 'Completed',
      remainingBalance: finalRemainingDue,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
      previousNextDueDate: targetMember.nextDueDate,
      previousLastBilledPeriod: targetMember.lastBilledPeriod,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const newTotalPaid = Number(m.totalPaid || 0) + amount;
        const isAdmissionPaid = resolveAdmissionStatus({
          currentStatus: m.admissionStatus,
          admissionFee: m.admissionFee,
          totalPaid: newTotalPaid,
          remainingDue: finalRemainingDue,
          netPlanFee: netPlanCharge,
        });

        const remainingPausedDue =
          m.isAbsent && typeof m.pausedDueAmount === 'number'
            ? (finalRemainingDue > 0 ? finalRemainingDue : undefined)
            : m.pausedDueAmount;

        return {
          ...m,
          status: m.isAbsent ? (finalRemainingDue > 0 ? 'PARTIAL' : 'PAID') : finalStatus,
          dueAmount: finalRemainingDue,
          dueStatusText: m.isAbsent
            ? (finalRemainingDue > 0 ? `₹${finalRemainingDue} remaining` : (finalAdvance > 0 ? `Advance: ₹${finalAdvance}` : 'Absent (Fee Paused by Policy)'))
            : finalDueStatusText,
          advanceCredit: finalAdvance > 0 ? finalAdvance : undefined,
          pausedDueAmount: remainingPausedDue,
          totalPaid: newTotalPaid,
          admissionStatus: isAdmissionPaid,
          nextDueDate: nextDueStr,
          lastBilledPeriod: finalBilledPeriod,
          updatedAt: now.toISOString(),
          history: [
            historyItem,
            ...pruneSettledPendingHistory(m.history, finalRemainingDue, currentPeriod),
          ],
        };
      })
    );

    setPayments((prev) => [newPayment, ...prev]);

    const validityPeriod = formatCycleValidityPeriod(
      nextDueStr,
      durationMonths,
      targetMember.billingStartDate || targetMember.joinedDate
    );

    return {
      receiptNumber: receiptNum,
      date: fullDateStr,
      time: timeStr,
      memberName: targetMember.fullName,
      phone: targetMember.phone,
      memberId: targetMember.id,
      amount,
      totalFee: effectiveTotalFee,
      mode,
      plan: targetMember.plan,
      periodLabel: currentPeriodLabel,
      validityPeriod,
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location,
      remainingDue: finalRemainingDue,
    };
  };

  // Refund / Cancel a Payment Transaction
  const refundPayment = (paymentIdOrReceiptNumber: string, reason = 'Payment refunded by admin'): boolean => {
    const targetTxn = payments.find(
      (p) => p.id === paymentIdOrReceiptNumber || p.receiptNumber === paymentIdOrReceiptNumber
    );
    if (!targetTxn || targetTxn.status === 'Refunded') {
      return false;
    }

    const now = new Date();
    const refundTimeStr = now.toISOString();

    // 1. Adjust target member's financial state first so we know exact post-refund balance
    const updatedMembers = members.map((m) => {
      if (m.id !== targetTxn.memberId) return m;
      return applyRefundToMember(m, targetTxn, reason, settings, now);
    });
    const updatedTargetMember = updatedMembers.find((m) => m.id === targetTxn.memberId);

    // 2. Mark transaction as Refunded & snapshot post-refund member due for receipt slips
    const updatedPayments = payments.map((p) => {
      if (p.id !== targetTxn.id) return p;
      return {
        ...p,
        status: 'Refunded' as const,
        refundedAt: refundTimeStr,
        refundReason: reason,
        postRefundDue: updatedTargetMember ? updatedTargetMember.dueAmount : undefined,
      };
    });

    skipNextAutoSyncRef.current = true;
    setPayments(updatedPayments);
    setMembers(updatedMembers);

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: refundTimeStr,
      settings,
      members: updatedMembers,
      payments: updatedPayments,
      receiptSeq: Math.max(receiptSeq, receiptSeqRef.current),
      memberSeq: Math.max(memberSeq, memberSeqRef.current),
    };
    enqueueEnvelopeWrite(envelope).catch((err) => {
      console.warn('Envelope write failed on refund:', err);
    });

    return true;
  };

  // Add Member (Fixes human-readable joiningDate slicing & canonical ISO billingStartDate)
  const addMember = (
    name: string,
    phone: string,
    plan: string,
    planFee: number,
    admissionFee: number,
    initialPaid: number,
    mode: PaymentMode = 'UPI',
    joiningDate?: string,
    photoUri?: string,
    discount: number = 0,
    recurringDiscount: number = 0
  ): { member: Member; receipt: PaymentReceipt | null } => {
    const now = new Date();
    const memberId = reserveMemberId();
    const initials = name
      .trim()
      .split(/\s+/)
      .map((part) => part[0]?.toUpperCase() || '')
      .slice(0, 2)
      .join('');

    const rawParsedJoin = joiningDate ? parseFlexibleDate(joiningDate) : now;
    const parsedJoinDate = !isNaN(rawParsedJoin.getTime()) ? rawParsedJoin : now;
    const effectiveJoinIso = toLocalISODate(parsedJoinDate);
    const displayJoinDate = `${formatDate(parsedJoinDate)} ${parsedJoinDate.getFullYear()}`;
    const preferredDay = parsedJoinDate.getDate();

    const durationMonths = resolvePlanDurationMonths(plan, settings);
    const nextDue = calculateNextDueDate(
      effectiveJoinIso,
      durationMonths,
      settings.dueDatePolicy,
      preferredDay
    );

    const totalInitialDue = Math.max(0, planFee + admissionFee - discount);
    const remainingDue = Math.max(0, totalInitialDue - initialPaid);
    const advanceCredit = Math.max(0, initialPaid - totalInitialDue);

    let initialStatus: Member['status'] = 'PENDING';
    let dueStatusText = 'Due Today';
    if (remainingDue === 0) {
      initialStatus = 'PAID';
      dueStatusText = advanceCredit > 0 ? `Advance: ₹${advanceCredit}` : 'Fees Cleared';
    } else if (initialPaid > 0) {
      initialStatus = 'PARTIAL';
      dueStatusText = `₹${remainingDue} remaining`;
    } else {
      dueStatusText = `Due ₹${remainingDue}`;
    }

    let receipt: PaymentReceipt | null = null;
    const historyList: MemberHistoryItem[] = [];
    const fullNowDateStr = `${formatDate(now)} ${now.getFullYear()}`;

    if (initialPaid > 0) {
      const receiptNum = reserveReceiptNumber();
      const timeStr = formatTime(now);

      const historyItem: MemberHistoryItem = {
        id: generateUniqueId('HIS'),
        monthYear: formatMonthYearPeriod(now),
        date: fullNowDateStr,
        status: initialStatus === 'PAID' ? 'Cleared' : 'Partial',
        details: `Initial payment (${plan}${admissionFee > 0 ? ' + Admission' : ''})`,
        amount: initialPaid,
        receiptNumber: receiptNum,
        mode,
        totalFee: totalInitialDue,
        remainingBalance: remainingDue,
        planName: plan,
      };
      historyList.push(historyItem);

      const paymentTxn: PaymentTransaction = {
        id: generateUniqueId('TXN'),
        receiptNumber: receiptNum,
        memberId,
        memberName: name.trim(),
        memberPhone: phone.trim(),
        memberInitials: initials,
        amount: initialPaid,
        totalFee: totalInitialDue,
        mode,
        planName: plan,
        periodLabel: formatShortMonthYear(now),
        dateGroup: 'TODAY',
        dateStr: fullNowDateStr,
        time: timeStr,
        status: 'Completed',
        remainingBalance: remainingDue,
        createdAt: now.toISOString(),
        dateConfidence: 'exact',
        previousNextDueDate: effectiveJoinIso,
        previousLastBilledPeriod: formatMonthYearPeriod(parsedJoinDate),
      };
      setPayments((prev) => [paymentTxn, ...prev]);

      const cycleEnd = parseFlexibleDate(nextDue);
      const validityPeriod =
        !isNaN(parsedJoinDate.getTime()) && !isNaN(cycleEnd.getTime())
          ? `${formatFullDate(parsedJoinDate)} to ${formatFullDate(cycleEnd)}`
          : undefined;

      receipt = {
        receiptNumber: receiptNum,
        date: fullNowDateStr,
        time: timeStr,
        memberName: name.trim(),
        phone: phone.trim(),
        memberId,
        amount: initialPaid,
        totalFee: totalInitialDue,
        mode,
        plan,
        periodLabel: formatShortMonthYear(now),
        validityPeriod,
        gymName: settings.gymName,
        location: settings.gymAddress || settings.location,
        remainingDue,
      };
    }

    const newMember: Member = {
      id: memberId,
      fullName: name.trim(),
      phone: phone.trim(),
      initials,
      status: initialStatus,
      dueAmount: remainingDue,
      dueStatusText,
      plan,
      planFee,
      totalPaid: initialPaid,
      joinedDate: displayJoinDate,
      admissionFee,
      admissionStatus: resolveAdmissionStatus({
        currentStatus: 'Pending',
        admissionFee,
        totalPaid: initialPaid,
        remainingDue,
        netPlanFee: Math.max(0, planFee - discount),
        joiningDiscount: discount,
        planFee,
      }),
      photoUri,
      discount: Math.max(0, Math.min(planFee > 0 ? planFee - 1 : 0, recurringDiscount || 0)),
      discountExplicit: recurringDiscount > 0 ? true : undefined,
      advanceCredit: advanceCredit > 0 ? advanceCredit : undefined,
      billingStartDate: effectiveJoinIso,
      nextDueDate: nextDue,
      planDurationMonths: durationMonths,
      lastBilledPeriod: formatMonthYearPeriod(parsedJoinDate),
      updatedAt: now.toISOString(),
      history: historyList,
    };

    let memberToInsert = newMember;
    if (effectiveJoinIso < toLocalISODate(now) && nextDue <= toLocalISODate(now)) {
      const { updatedMembers, newTransactions } = processRecurringBilling(
        [newMember],
        settings,
        () => reserveReceiptNumber()
      );
      if (updatedMembers[0]) {
        memberToInsert = updatedMembers[0];
      }
      if (newTransactions.length > 0) {
        setPayments((prev) => [...newTransactions, ...prev]);
      }
    }

    setMembers((prev) => [memberToInsert, ...prev]);

    return { member: memberToInsert, receipt };
  };

  const updateMemberPhoto = (memberId: string, photoUri?: string) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, photoUri, updatedAt: new Date().toISOString() } : m
      )
    );
  };

  const updateMember = (
    memberId: string,
    updates: {
      fullName: string;
      phone: string;
      plan: string;
      planFee: number;
      planDurationMonths?: number;
      admissionFee?: number;
      discount?: number;
    }
  ): boolean => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return false;

    const trimmedName = updates.fullName.trim();
    if (!trimmedName) return false;

    const initials =
      trimmedName
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || 'RG';

    const cleanedPhone = updates.phone ? getStandardIndian10Digit(updates.phone.trim()) : '';
    const now = new Date();

    const oldDuration = target.planDurationMonths || 1;
    const newDuration = updates.planDurationMonths || oldDuration;
    const clampedDiscount = Math.max(
      0,
      Math.min(updates.planFee > 0 ? updates.planFee - 1 : 0, updates.discount || 0)
    );

    const oldNet = Math.max(0, (target.planFee || 500) - (target.discount || 0));
    const newNet = Math.max(0, updates.planFee - clampedDiscount);
    const effectiveAdmissionFeePreview =
      typeof updates.admissionFee === 'number' ? updates.admissionFee : target.admissionFee;
    const planFeeDiff = newNet - oldNet;
    let admissionDiff = 0;
    if (typeof updates.admissionFee === 'number' && target.admissionStatus === 'Pending') {
      admissionDiff = updates.admissionFee - (target.admissionFee || 0);
    }
    const feeDiff = planFeeDiff + admissionDiff;
    const newDue = target.dueAmount > 0 ? Math.max(0, target.dueAmount + feeDiff) : 0;
    const oldFullCycle =
      oldNet + (target.admissionStatus === 'Pending' ? (target.admissionFee || 0) : 0);
    const newFullCycle =
      newNet + (target.admissionStatus === 'Pending' ? (effectiveAdmissionFeePreview || 0) : 0);
    const wasTruePartial =
      target.status === 'PARTIAL' && target.dueAmount > 0 && target.dueAmount < oldFullCycle;
    const newStatus = (
      newDue > 0
        ? wasTruePartial && newDue < newFullCycle
          ? 'PARTIAL'
          : 'PENDING'
        : 'PAID'
    ) as PaymentStatus;
    const newDueStatusText =
      newDue > 0
        ? `Due ₹${newDue}`
        : target.advanceCredit && target.advanceCredit > 0
        ? `Advance: ₹${target.advanceCredit}`
        : 'Fees Cleared';

    let updatedNextDueDate = target.nextDueDate;
    if (newDuration !== oldDuration && target.nextDueDate) {
      const cycleStart = rewindDueDate(target.nextDueDate, oldDuration);
      if (cycleStart) {
        const parsedBase = parseFlexibleDate(target.joinedDate || cycleStart);
        const preferredDay =
          !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;
        updatedNextDueDate = calculateNextDueDate(
          cycleStart,
          newDuration,
          settings.dueDatePolicy,
          preferredDay
        );
      }
    }

    const updatedMembers = members.map((m) => {
      if (m.id !== memberId) return m;
      const effectiveAdmissionFee =
        typeof updates.admissionFee === 'number' ? updates.admissionFee : m.admissionFee;
      const admissionFeeIncreased =
        typeof updates.admissionFee === 'number' &&
        updates.admissionFee > (m.admissionFee || 0);
      const newAdmissionStatus = resolveAdmissionStatus({
        currentStatus: m.admissionStatus,
        admissionFee: effectiveAdmissionFee,
        totalPaid: m.totalPaid,
        remainingDue: newDue,
        netPlanFee: newNet,
        preservePaidIfCovered: !admissionFeeIncreased,
      });

      const updatedHistory =
        m.dueAmount > 0 && newDue !== m.dueAmount && Array.isArray(m.history)
          ? m.history.map((h) => {
              if (
                h.status === 'Pending' &&
                h.id?.startsWith('H-ACCRUE') &&
                (h.totalFee === m.dueAmount || h.remainingBalance === m.dueAmount)
              ) {
                return {
                  ...h,
                  totalFee: newDue,
                  remainingBalance: newDue,
                  details: (h.details || '').replace(`₹${m.dueAmount}`, `₹${newDue}`),
                };
              }
              return h;
            })
          : m.history;

      return {
        ...m,
        fullName: trimmedName,
        phone: cleanedPhone,
        initials,
        plan: updates.plan,
        planFee: updates.planFee,
        planDurationMonths: newDuration,
        admissionFee: effectiveAdmissionFee,
        admissionStatus: newAdmissionStatus,
        discount: clampedDiscount,
        discountExplicit: clampedDiscount > 0 ? true : undefined,
        nextDueDate: updatedNextDueDate,
        dueAmount: newDue,
        pausedDueAmount: m.isAbsent ? newDue : m.pausedDueAmount,
        status: newStatus,
        dueStatusText: m.isAbsent ? 'Absent (Fee Paused by Policy)' : newDueStatusText,
        history: updatedHistory,
        updatedAt: now.toISOString(),
      };
    });

    const updatedPayments = payments.map((p) => {
      if (p.memberId !== memberId) return p;
      return {
        ...p,
        memberName: trimmedName,
        memberPhone: cleanedPhone,
      };
    });

    skipNextAutoSyncRef.current = true;
    setMembers(updatedMembers);
    setPayments(updatedPayments);

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: now.toISOString(),
      settings,
      members: updatedMembers,
      payments: updatedPayments,
      receiptSeq: receiptSeqRef.current,
      memberSeq: memberSeqRef.current,
    };
    enqueueEnvelopeWrite(envelope).catch((err) => {
      console.warn('Auto-sync envelope write failed:', err);
    });

    return true;
  };

  const deleteMember = (memberId: string, purgePayments = false): boolean => {
    const idx = members.findIndex((m) => m.id === memberId);
    if (idx === -1) return false;

    const toDelete = members[idx];

    if (!purgePayments) {
      // Archive member instead of permanent deletion so payment history stays linked
      setDeletedBackup({
        member: toDelete,
        index: idx,
        purgedPayments: [],
      });
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? { ...m, isArchived: true, updatedAt: new Date().toISOString() }
            : m
        )
      );
      return true;
    }

    // Permanent delete: clean up photo file of the member being purged
    if (toDelete.photoUri) {
      deleteLocalAvatarFile(toDelete.photoUri).catch(() => {});
    }
    if (deletedBackup?.member?.photoUri && deletedBackup.member.id !== toDelete.id) {
      deleteLocalAvatarFile(deletedBackup.member.photoUri).catch(() => {});
    }

    const purged = payments.filter((p) => p.memberId === memberId);
    setDeletedBackup({
      member: toDelete,
      index: idx,
      purgedPayments: purged,
    });

    setMembers((prev) => prev.filter((m) => m.id !== memberId));
    setPayments((prev) => prev.filter((p) => p.memberId !== memberId));
    return true;
  };

  const undoDeleteMember = (): boolean => {
    if (!deletedBackup) return false;
    const { member, index, purgedPayments } = deletedBackup;

    setMembers((prev) => {
      const existingIdx = prev.findIndex((m) => m.id === member.id);
      if (existingIdx !== -1) {
        // Restore archived member
        return prev.map((m) => (m.id === member.id ? { ...member, isArchived: false } : m));
      }
      const copy = [...prev];
      copy.splice(Math.min(index, copy.length), 0, { ...member, isArchived: false });
      return copy;
    });

    if (purgedPayments.length > 0) {
      setPayments((prev) => [...purgedPayments, ...prev]);
    }

    setDeletedBackup(null);
    return true;
  };

  const unarchiveMember = (memberId: string): boolean => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return false;

    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              isArchived: false,
              updatedAt: new Date().toISOString(),
            }
          : m
      )
    );
    return true;
  };

  // Waive Member Fee (Preserves Pending admissionStatus while advancing cycle cleanly)
  const waiveMemberFee = (memberId: string, reason = 'Fee waived by admin'): boolean => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return false;

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const computed = computeMemberDueStatus(target, settings, now);
    const waivedAmount = computed.dueAmount > 0 ? computed.dueAmount : target.dueAmount;

    // If nothing is owed and nextDueDate is already in the future, do not advance or waive anything
    if (waivedAmount === 0 && (!target.nextDueDate || target.nextDueDate > todayIso)) {
      return false;
    }

    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? applyWaiveToMember(m, reason, settings, now) : m))
    );
    return true;
  };

  // Silently wipes accidental due with ZERO payment/waiver record and returns pre-wipe snapshot for Undo
  const wipeMemberDue = (memberId: string): Member | null => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return null;

    const now = new Date();
    const computed = computeMemberDueStatus(target, settings, now);
    const effectiveDue = computed.dueAmount > 0 ? computed.dueAmount : target.dueAmount;
    if (effectiveDue <= 0) return null;

    const snapshot: Member = {
      ...target,
      history: target.history ? [...target.history] : [],
      waivedPeriods: target.waivedPeriods ? [...target.waivedPeriods] : undefined,
    };

    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? applyWipeDueToMember(m, settings, now) : m))
    );

    return snapshot;
  };

  // Silently wipes accidental advance credit or extra advance cycle with ZERO record and returns snapshot for Undo
  const wipeMemberAdvance = (
    memberId: string
  ): { snapshot: Member; wipedLabel: string } | null => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return null;

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const computed = computeMemberDueStatus(target, settings, now);
    if (computed.dueAmount > 0 || target.dueAmount > 0) return null;

    const existingAdvance =
      typeof target.advanceCredit === 'number' && target.advanceCredit > 0
        ? target.advanceCredit
        : 0;
    const durationMonths = resolvePlanDurationMonths(
      target.plan,
      settings,
      target.planDurationMonths
    );
    const rewoundOnce = target.nextDueDate
      ? rewindDueDate(target.nextDueDate, durationMonths)
      : undefined;
    const hasExtraFutureCycle = Boolean(rewoundOnce && rewoundOnce > todayIso);

    if (existingAdvance <= 0 && !hasExtraFutureCycle) {
      return null;
    }

    const snapshot: Member = {
      ...target,
      history: target.history ? [...target.history] : [],
      waivedPeriods: target.waivedPeriods ? [...target.waivedPeriods] : undefined,
    };

    const isFrozen = Boolean(settings.absentMonthPolicy && target.isAbsent);
    const nextDueDateUpdated = existingAdvance > 0 ? target.nextDueDate : rewoundOnce;
    const wipedLabel =
      existingAdvance > 0 ? `Advance ₹${existingAdvance}` : 'Queued advance cycle';

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        return {
          ...m,
          advanceCredit: existingAdvance > 0 ? undefined : m.advanceCredit,
          nextDueDate: nextDueDateUpdated,
          dueStatusText: isFrozen ? 'Absent (Fee Paused by Policy)' : 'Fees Cleared',
          updatedAt: now.toISOString(),
        };
      })
    );

    return { snapshot, wipedLabel };
  };

  const restoreMemberSnapshot = (snapshot: Member): boolean => {
    if (!snapshot || !snapshot.id) return false;
    setMembers((prev) => prev.map((m) => (m.id === snapshot.id ? snapshot : m)));
    return true;
  };

  // Toggle Member Absent (Preserves pausedDueAmount and shifts past nextDueDate on return)
  const toggleMemberAbsent = (memberId: string): boolean => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return false;

    const isGoingAbsent = !target.isAbsent;
    const now = new Date();
    const todayIso = toLocalISODate(now);

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;

        if (isGoingAbsent) {
          const liveDue =
            m.dueAmount > 0
              ? m.dueAmount
              : computeMemberDueStatus({ ...m, isAbsent: false }, settings, now).dueAmount;
          return {
            ...m,
            isAbsent: true,
            absentFrom: todayIso,
            absentUntil: undefined,
            pausedDueAmount: liveDue,
            dueStatusText: 'Absent (Fee Paused by Policy)',
            updatedAt: now.toISOString(),
          };
        }

        // Resuming from absence: restore pausedDueAmount and advance nextDueDate from today so member is not double-billed
        const restoredDue =
          typeof m.pausedDueAmount === 'number' ? m.pausedDueAmount : m.dueAmount;
        let resumedNextDue = m.nextDueDate;
        const durationMonths = resolvePlanDurationMonths(
          m.plan,
          settings,
          m.planDurationMonths
        );
        const parsedBase = parseFlexibleDate(
          m.joinedDate || m.billingStartDate
        );
        const preferredDay =
          !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

        if (!resumedNextDue || resumedNextDue <= todayIso) {
          resumedNextDue = calculateNextDueDate(
            todayIso,
            durationMonths,
            settings.dueDatePolicy,
            preferredDay
          );
        }

        const currentPeriod = formatMonthYearPeriod(now);

        return {
          ...m,
          isAbsent: false,
          absentFrom: undefined,
          absentUntil: todayIso,
          dueAmount: restoredDue,
          pausedDueAmount: undefined,
          billingStartDate: m.billingStartDate || todayIso,
          lastBilledPeriod: currentPeriod,
          nextDueDate: resumedNextDue,
          status: restoredDue > 0 ? ('PENDING' as const) : ('PAID' as const),
          dueStatusText:
            restoredDue > 0
              ? `Due ₹${restoredDue}`
              : m.advanceCredit && m.advanceCredit > 0
              ? `Advance: ₹${m.advanceCredit}`
              : 'Fees Cleared',
          updatedAt: now.toISOString(),
        };
      })
    );
    return true;
  };

  // Full Database Backup Export (Batched avatar Base64 encoding to stay smooth on large rosters)
  const exportBackup = async (): Promise<GymBackupData> => {
    const portableMembers = await mapInBatches(members, 10, async (m) => {
      if (!m.photoUri) return m;
      const base64Uri = await readAvatarAsBase64DataUri(m.photoUri);
      return {
        ...m,
        photoUri: base64Uri || m.photoUri,
      };
    });

    return {
      app: 'RoyalGym',
      version: '3.0',
      exportedAt: new Date().toISOString(),
      settings,
      members: portableMembers,
      payments,
      receiptSeq: Math.max(receiptSeq, receiptSeqRef.current),
      memberSeq: Math.max(memberSeq, memberSeqRef.current),
    };
  };

  // Streaming Backup Export directly to a local file URI (supports 100 MB+ backups with <10 MB RAM)
  const exportBackupToFile = async (
    destFileUri: string,
    onProgress?: (progress: StreamingBackupProgress) => void
  ): Promise<void> => {
    await streamExportBackupToLocalFile(
      destFileUri,
      {
        settings,
        members,
        payments,
        receiptSeq: Math.max(receiptSeq, receiptSeqRef.current),
        memberSeq: Math.max(memberSeq, memberSeqRef.current),
      },
      readAvatarAsBase64DataUri,
      onProgress
    );
  };

  // Shared helper that validates, snapshots current DB, migrates, bills, and commits a normalized backup payload
  const applyRestoredBackup = async (
    backup: GymBackupData,
    avatarsAlreadyPersisted = false
  ): Promise<{ membersCount: number; paymentsCount: number }> => {
    validateBackupVersionTag(backup.version);
    const sanitizedImported = sanitizeImportedSettings(backup.settings);
    const mergedSettings: GymSettings =
      backup.settings && typeof backup.settings === 'object' && !Array.isArray(backup.settings)
        ? {
            ...INITIAL_SETTINGS,
            ...sanitizedImported,
            plans:
              Array.isArray(sanitizedImported.plans) && sanitizedImported.plans.length > 0
                ? sanitizedImported.plans
                : settings.plans && settings.plans.length > 0
                ? settings.plans
                : DEFAULT_PLANS,
          }
        : settings;

    const safeInputMembers = backup.members.filter(
      (m): m is Member =>
        Boolean(
          m &&
            typeof m === 'object' &&
            !Array.isArray(m) &&
            (typeof m.id === 'string' || typeof m.fullName === 'string')
        )
    );
    const safeInputPayments = backup.payments.filter(
      (p): p is PaymentTransaction =>
        Boolean(
          p &&
            typeof p === 'object' &&
            !Array.isArray(p) &&
            (typeof p.amount !== 'number' || (Number.isFinite(p.amount) && p.amount >= 0))
        )
    );

    // Save a safety copy of existing data before overwriting it with a restored backup
    if (membersRef.current.length > 0 || paymentsRef.current.length > 0) {
      const preRestoreEnvelope: DatabaseEnvelope = {
        version: 3,
        timestamp: new Date().toISOString(),
        settings: settingsRef.current,
        members: membersRef.current,
        payments: paymentsRef.current,
        receiptSeq: receiptSeqRef.current,
        memberSeq: memberSeqRef.current,
      };
      if (Platform.OS !== 'web' && DB_PRE_RESTORE_FILE_URI) {
        await streamExportBackupToLocalFile(DB_PRE_RESTORE_FILE_URI, preRestoreEnvelope).catch(
          () => {}
        );
      } else {
        const compact = JSON.stringify(preRestoreEnvelope);
        if (compact.length <= ASYNC_STORAGE_SAFE_LIMIT) {
          await AsyncStorage.setItem(STORAGE_KEY_PRE_RESTORE, compact).catch(() => {});
        }
      }
    }

    const membersWithPersistedPhotos = avatarsAlreadyPersisted
      ? safeInputMembers
      : await mapInBatches(safeInputMembers, 10, async (m) => {
          const safePhoto = sanitizeAvatarUri(m.photoUri);
          if (!safePhoto) {
            return { ...m, photoUri: undefined };
          }
          if (!safePhoto.startsWith('data:image/')) {
            return { ...m, photoUri: safePhoto };
          }
          const fileUri = await persistBase64AvatarToFile(safePhoto);
          return {
            ...m,
            photoUri: fileUri || safePhoto,
          };
        });

    // Yield one tick before CPU-heavy schema migration & billing rollover on large datasets
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    const migrated = migrateToV3({
      members: membersWithPersistedPhotos,
      payments: safeInputPayments,
      settings: mergedSettings,
      receiptSeq: backup.receiptSeq,
      memberSeq: backup.memberSeq,
    });

    const safeReceiptSeq = computeSafeReceiptSeq(
      Math.max(Number(backup.receiptSeq || 0), receiptSeqRef.current),
      migrated.payments
    );
    const safeMemberSeq = computeSafeMemberSeq(
      Math.max(Number(backup.memberSeq || 0), memberSeqRef.current),
      migrated.members
    );

    receiptSeqRef.current = safeReceiptSeq;
    setReceiptSeq(safeReceiptSeq);
    memberSeqRef.current = safeMemberSeq;
    setMemberSeq(safeMemberSeq);

    const { updatedMembers, newTransactions } = processRecurringBilling(
      migrated.members,
      mergedSettings,
      () => {
        const cur = receiptSeqRef.current;
        receiptSeqRef.current = cur + 1;
        setReceiptSeq(cur + 1);
        return generateReceiptNumber(cur, getGymPrefix(mergedSettings.gymName));
      }
    );

    const finalPayments =
      newTransactions.length > 0
        ? [...newTransactions, ...migrated.payments]
        : migrated.payments;

    const coordinator = getPersistenceCoordinator();
    coordinator.cancelPendingDebounced();
    storageReadBlockedRef.current = false;
    coordinator.setReadBlocked(false);
    skipNextAutoSyncRef.current = true;
    setDeletedBackup(null);
    setMembers(updatedMembers);
    setPayments(finalPayments);
    setSettings(mergedSettings);

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: mergedSettings,
      members: updatedMembers,
      payments: finalPayments,
      receiptSeq: receiptSeqRef.current,
      memberSeq: safeMemberSeq,
    };

    const persisted = await enqueueEnvelopeWrite(envelope, true, true);
    if (!persisted) {
      throw new Error(
        'Backup could not be saved to device storage. Please verify free storage space and try again.'
      );
    }
    await AsyncStorage.setItem(STORAGE_KEY_SETUP_ONBOARDING_DONE, 'true').catch(() => {});
    return {
      membersCount: updatedMembers.length,
      paymentsCount: finalPayments.length,
    };
  };

  // Safe Database Restore (Normalizes v1/v2/v3 schemas, batches avatar writes, yields UI, writes atomically)
  const restoreBackup = async (rawBackup: GymBackupData): Promise<boolean> => {
    const backup = normalizeBackupPayload(rawBackup);
    await applyRestoredBackup(backup, false);
    return true;
  };

  // Streaming Database Restore directly from picked .json URI (handles 100 MB+ files cleanly)
  const restoreBackupFromFile = async (
    fileUri: string,
    onProgress?: (progress: StreamingBackupProgress) => void
  ): Promise<{ membersCount: number; paymentsCount: number }> => {
    const persistAvatar = async (m: Member): Promise<Member> => {
      const safePhoto = sanitizeAvatarUri(m.photoUri);
      if (!safePhoto) {
        return { ...m, photoUri: undefined };
      }
      if (!safePhoto.startsWith('data:image/')) {
        return { ...m, photoUri: safePhoto };
      }
      const persistedUri = await persistBase64AvatarToFile(safePhoto);
      return {
        ...m,
        photoUri: persistedUri || safePhoto,
      };
    };

    const parsedBackup = await streamParseBackupFileUri(fileUri, {
      transformMember: persistAvatar,
      onProgress,
    });
    return applyRestoredBackup(parsedBackup, true);
  };

  const updateSettings = useCallback((newSettings: Partial<GymSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      if (newSettings.location && !newSettings.gymAddress) {
        updated.gymAddress = newSettings.location;
      }
      if (newSettings.gymAddress && !newSettings.location) {
        updated.location = newSettings.gymAddress;
      }
      if (typeof newSettings.monthlyFee === 'number') {
        updated.monthlyFee = Math.max(0, newSettings.monthlyFee);
        if (updated.plans) {
          updated.plans = updated.plans.map((p) =>
            p.durationMonths === 1 ? { ...p, fee: updated.monthlyFee } : p
          );
        }
      }
      if (typeof newSettings.admissionFee === 'number') {
        updated.admissionFee = Math.max(0, newSettings.admissionFee);
      }
      if (newSettings.plans && newSettings.plans.length > 0) {
        const p1 = newSettings.plans.find((p) => p.durationMonths === 1) || newSettings.plans[0];
        const p2 = newSettings.plans.find((p) => p.durationMonths === 3) || newSettings.plans[1];
        if (p1) updated.monthlyFee = p1.fee;
        if (p2) updated.quarterlyFee = p2.fee;
      }
      return updated;
    });
  }, []);

  return (
    <GymContext.Provider
      value={{
        members: computedMembers,
        payments,
        settings,
        stats,
        isHydrated,
        isSessionUnlocked,
        setSessionUnlocked,
        markMemberPaid,
        recordCustomPayment,
        refundPayment,
        addMember,
        updateMemberPhoto,
        updateMember,
        deleteMember,
        unarchiveMember,
        undoDeleteMember,
        hasDeletedMemberToUndo: Boolean(deletedBackup),
        waiveMemberFee,
        wipeMemberDue,
        wipeMemberAdvance,
        restoreMemberSnapshot,
        toggleMemberAbsent,
        exportBackup,
        exportBackupToFile,
        restoreBackup,
        restoreBackupFromFile,
        updateSettings,
        refreshLedger,
        storageWarning,
        clearStorageWarning,
      }}
    >
      {children}
    </GymContext.Provider>
  );
};

const FALLBACK_STATS: FinancialStats = {
  totalCollected: 0,
  thisMonthCollected: 0,
  thisWeekCollected: 0,
  totalPending: 0,
  settlementRatio: 100,
  activeCount: 0,
  paidCount: 0,
  pendingCount: 0,
  expiredCount: 0,
  collectionGrowthPct: 0,
  outstandingRatePct: 0,
};

const FALLBACK_GYM_CONTEXT: GymContextType = {
  members: [],
  payments: [],
  settings: INITIAL_SETTINGS,
  stats: FALLBACK_STATS,
  isHydrated: false,
  isSessionUnlocked: false,
  setSessionUnlocked: () => {},
  markMemberPaid: () => null,
  recordCustomPayment: () => null,
  refundPayment: () => false,
  addMember: () => ({ member: {} as Member, receipt: null }),
  updateMemberPhoto: () => {},
  updateMember: () => false,
  deleteMember: () => false,
  unarchiveMember: () => false,
  undoDeleteMember: () => false,
  hasDeletedMemberToUndo: false,
  waiveMemberFee: () => false,
  wipeMemberDue: () => null,
  wipeMemberAdvance: () => null,
  restoreMemberSnapshot: () => false,
  toggleMemberAbsent: () => false,
  exportBackup: async () => ({} as GymBackupData),
  exportBackupToFile: async () => {},
  restoreBackup: async () => false,
  restoreBackupFromFile: async () => ({ membersCount: 0, paymentsCount: 0 }),
  updateSettings: () => {},
  refreshLedger: () => {},
  storageWarning: null,
  clearStorageWarning: () => {},
};

export const useGym = (): GymContextType => {
  const context = useContext(GymContext);
  if (!context) {
    return FALLBACK_GYM_CONTEXT;
  }
  return context;
};