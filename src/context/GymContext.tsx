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
  parseMoneyInput,
  MAX_MONEY_AMOUNT,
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
  resolveEffectivePlanFee,
  resolveSyncedAnchorForStoredDue,
  pruneSettledPendingHistory,
  applyWaiveToMember,
  applyWipeDueToMember,
  applyMarkPastCycleAbsent,
  restoreArchivedMember,
  computeMsUntilNextLocalMidnight,
  findDuplicatePhoneMember,
  computeMemberEditUpdate,
  applyToggleMemberAbsent,
  applyUndoArchiveMember,
  computeInitialJoinSchedule,
  isMemberBillingPaused,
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
  persistBase64AvatarToFile,
  migrateLegacyAvatarToPersistentFile,
  sanitizeAvatarUri,
} from '../utils/avatarStorage';
import {
  mapInBatches,
  normalizeBackupPayload,
  persistPreRestoreSafetySnapshot,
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

function parseStoredLedger(raw: string): DatabaseEnvelope {
  const value = JSON.parse(raw);
  if (value?.version !== 3 || !Array.isArray(value.members) || !Array.isArray(value.payments) ||
      (value.memberCount != null && value.memberCount !== value.members.length) ||
      (value.paymentCount != null && value.paymentCount !== value.payments.length)) {
    throw new Error('Incomplete stored ledger');
  }
  return value;
}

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
    return parseStoredLedger(raw);
  };

  try {
    const primary = await tryParsePath(DB_FILE_URI);
    if (primary) return primary;
  } catch (error) {
    const temp = DB_TMP_FILE_URI && await tryParsePath(DB_TMP_FILE_URI);
    if (temp) return temp;
    throw error;
  }
  return DB_TMP_FILE_URI ? tryParsePath(DB_TMP_FILE_URI) : null;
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
  markMemberPaid: (memberId: string, mode?: PaymentMode) => Promise<PaymentReceipt | null>;
  recordCustomPayment: (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ) => Promise<PaymentReceipt | null>;
  refundPayment: (paymentIdOrReceiptNumber: string, reason?: string) => Promise<boolean>;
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
    recurringDiscount?: number,
    paidUpToToday?: boolean
  ) => Promise<{ member: Member; receipt: PaymentReceipt | null } | null>;
  updateMemberPhoto: (memberId: string, photoUri?: string) => Promise<boolean>;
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
  ) => Promise<boolean>;
  deleteMember: (memberId: string, purgePayments?: boolean) => Promise<boolean>;
  unarchiveMember: (memberId: string) => Promise<boolean>;
  undoDeleteMember: () => Promise<boolean>;
  hasDeletedMemberToUndo: boolean;
  waiveMemberFee: (memberId: string, reason?: string) => Promise<boolean>;
  markPastCycleAbsent: (memberId: string, periodLabel: string, cycleAmount: number) => Promise<boolean>;
  wipeMemberDue: (memberId: string) => Promise<Member | null>;
  wipeMemberAdvance: (memberId: string) => Promise<{ snapshot: Member; wipedLabel: string } | null>;
  restoreMemberSnapshot: (snapshot: Member) => Promise<boolean>;
  toggleMemberAbsent: (memberId: string) => Promise<boolean>;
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
  updateSettings: (newSettings: Partial<GymSettings>) => Promise<boolean>;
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
  const [isSessionUnlocked, setSessionUnlocked] = useState(false);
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
  const paymentActionInFlightRef = useRef(false);
  const lastWriteTime = useRef(0);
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
      lastWriteTime.current = Math.max(Date.now(), lastWriteTime.current + 1);
      return coordinator.enqueueImmediate({ ...envelope, timestamp: new Date(lastWriteTime.current).toISOString() }, {
        forceReplace,
        allowWhenReadBlocked,
      });
    },
    [getPersistenceCoordinator]
  );

  const persistAndCommitState = useCallback(
    async (
      nextMembers: Member[],
      nextPayments: PaymentTransaction[] = paymentsRef.current,
      nextSettings: GymSettings = settingsRef.current
    ): Promise<boolean> => {
      const envelope: DatabaseEnvelope = {
        version: 3,
        timestamp: new Date().toISOString(),
        settings: nextSettings,
        members: nextMembers,
        payments: nextPayments,
        receiptSeq: Math.max(receiptSeqRef.current, 1001),
        memberSeq: Math.max(memberSeqRef.current, 101),
      };
      const saved = await enqueueEnvelopeWrite(envelope).catch(() => false);
      if (!saved) {
        return false;
      }
      membersRef.current = nextMembers;
      paymentsRef.current = nextPayments;
      settingsRef.current = nextSettings;
      skipNextAutoSyncRef.current = true;
      setMembers(nextMembers);
      setPayments(nextPayments);
      setSettings(nextSettings);
      setReceiptSeq(receiptSeqRef.current);
      setMemberSeq(memberSeqRef.current);
      return true;
    },
    [enqueueEnvelopeWrite]
  );

  // A mutation owns the current snapshot until its durable write completes.
  const saveChange = useCallback(async (
    nextMembers: Member[],
    nextPayments = paymentsRef.current,
    nextSettings = settingsRef.current
  ) => {
    if (paymentActionInFlightRef.current || storageReadBlockedRef.current) return false;
    paymentActionInFlightRef.current = true;
    try {
      return await persistAndCommitState(nextMembers, nextPayments, nextSettings);
    } finally {
      paymentActionInFlightRef.current = false;
    }
  }, [persistAndCommitState]);

  // An Undo belongs only to the exact member version produced by its wipe.
  const undoVersions = useRef(new WeakMap<Member, Member>());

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
    return generateReceiptNumber(current, getGymPrefix(settings.gymName));
  };

  const reserveMemberId = (): string => {
    const current = memberSeqRef.current;
    memberSeqRef.current = current + 1;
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
        const allSqliteRowsCorrupt =
          sqliteRes.status === 'ok' &&
          sqliteRes.envelope !== null &&
          sqliteRes.envelope.members.length === 0 &&
          sqliteRes.envelope.payments.length === 0 &&
          (sqliteRes.skippedMemberRows > 0 || sqliteRes.skippedPaymentRows > 0);
        if (allSqliteRowsCorrupt) {
          storageReadBlockedRef.current = true;
          if (isMounted) {
            setStorageWarning({
              title: 'Database Read Blocked',
              message:
                'Stored member rows could not be parsed cleanly. Auto-save is paused to protect existing records. Please restore a backup if needed.',
              type: 'error',
            });
          }
          return;
        }
        if (
          sqliteRes.status === 'ok' &&
          (sqliteRes.skippedMemberRows > 0 ||
            sqliteRes.skippedPaymentRows > 0 ||
            sqliteRes.settingsCorrupt) &&
          isMounted
        ) {
          setStorageWarning({
            title: 'Partial Data Recovery Notice',
            message: `${sqliteRes.skippedMemberRows} member and ${sqliteRes.skippedPaymentRows} payment row(s) could not be parsed cleanly.${
              sqliteRes.settingsCorrupt ? ' Settings were reset to defaults cleanly.' : ''
            } Valid data was loaded safely.`,
            type: 'warning',
          });
        }

        // SQLite can still open after a failed transaction was saved to a fallback.
        // Compare durable snapshots before considering any older v2 keys.
        const [fileEnv, storedEnvelope] = await Promise.all([
          readDatabaseEnvelopeFromFileSafe(),
          AsyncStorage.getItem(STORAGE_KEY_DATABASE_V3),
        ]);
        const asyncEnv = storedEnvelope === null ? null : parseStoredLedger(storedEnvelope);
        let chosenEnvelope = sqliteEnv;
        for (const candidate of [fileEnv, asyncEnv]) {
          if (!candidate) continue;
          const time = Date.parse(candidate.timestamp);
          if (!chosenEnvelope || (Number.isFinite(time) &&
              (!Number.isFinite(Date.parse(chosenEnvelope.timestamp)) || time > Date.parse(chosenEnvelope.timestamp)))) {
            chosenEnvelope = candidate;
          }
        }
        lastWriteTime.current = Date.parse(chosenEnvelope?.timestamp || '') || 0;
        const loadedFromSqlite = Boolean(sqliteEnv && chosenEnvelope === sqliteEnv);
        const [storedMembers, storedPayments, storedSettings, storedReceiptSeq, storedMemberSeq, storedOverflowMarker] =
          chosenEnvelope ? [] : await Promise.all([
            AsyncStorage.getItem(STORAGE_KEY_MEMBERS),
            AsyncStorage.getItem(STORAGE_KEY_PAYMENTS),
            AsyncStorage.getItem(STORAGE_KEY_SETTINGS),
            AsyncStorage.getItem(STORAGE_KEY_RECEIPT_SEQ),
            AsyncStorage.getItem(STORAGE_KEY_MEMBER_SEQ),
            AsyncStorage.getItem(STORAGE_KEY_DATABASE_OVERFLOW),
          ]);

        let rawMembers = INITIAL_MEMBERS;
        let rawPayments = INITIAL_PAYMENTS;
        let rawSettings = INITIAL_SETTINGS;
        let rawReceiptSeq = 1001;
        let rawMemberSeq = 101;
        let loadedFromEnvelope = false;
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

        if (!loadedFromEnvelope && storedOverflowMarker === 'true' && Platform.OS !== 'web') {
          storageReadBlockedRef.current = true;
          if (isMounted) {
            setStorageWarning({
              title: 'Large Database Read Error',
              message:
                'Large file-backed gym records could not be loaded on startup. Auto-save is paused to avoid overwriting existing data.',
              type: 'error',
            });
          }
          return;
        }

        if (!loadedFromEnvelope) {
          if (storedMembers != null) {
            rawMembers = JSON.parse(storedMembers);
            if (!Array.isArray(rawMembers)) throw new Error('Invalid legacy member records');
          }
          if (storedPayments != null) {
            rawPayments = JSON.parse(storedPayments);
            if (!Array.isArray(rawPayments)) throw new Error('Invalid legacy payment records');
          }
          if (storedSettings != null) {
            const parsed = JSON.parse(storedSettings);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid legacy settings');
            rawSettings = {
              ...INITIAL_SETTINGS,
              ...parsed,
              plans: Array.isArray(parsed.plans) && parsed.plans.length ? parsed.plans : DEFAULT_PLANS,
            };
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

        if (rawSettings.plans.some(p => !p || typeof p.name !== 'string')) {
          const plans = sanitizeImportedSettings(rawSettings).plans;
          rawSettings = { ...rawSettings, plans: plans?.length ? plans : DEFAULT_PLANS };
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
    lastWriteTime.current = Math.max(Date.now(), lastWriteTime.current + 1);
    envelope.timestamp = new Date(lastWriteTime.current).toISOString();
    coordinator.scheduleDebounced(envelope, 120);
  }, [members, payments, settings, receiptSeq, memberSeq, isHydrated, enqueueEnvelopeWrite, getPersistenceCoordinator]);

  useEffect(() => {
    return () => {
      getPersistenceCoordinator().flushPending().catch(() => {});
    };
  }, [enqueueEnvelopeWrite, getPersistenceCoordinator]);

  // Dynamically computed members with identity preservation (keeps React.memo list rows fast)
  const computedMembers = useMemo(() => {
    void refreshTick;
    const referenceDate = new Date();
    let changed = false;
    const next = members.map((m) => {
      const computed = computeMemberDueStatus(m, settings, referenceDate);
      // Archived balances remain collectible, but never accrue or enter active totals.
      if (m.isArchived) {
        const dueAmount = Math.max(0, m.dueAmount - (m.advanceCredit || 0));
        if (dueAmount === m.dueAmount) return m;
        changed = true;
        return { ...m, dueAmount };
      }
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
    void refreshTick;
    const referenceDate = new Date();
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
        !isMemberBillingPaused(m, settings.absentMonthPolicy) &&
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
      syncDueNotifications(
        computedMembers,
        settings.notificationReminders,
        settings.dailySummaryTime,
        settings.gymName,
        settings.absentMonthPolicy
      )
        .then((didSync) => {
          if (didSync || !settings.notificationReminders) {
            lastNotificationSigRef.current = sig;
          }
        })
        .catch((err) => console.warn('[Notifications] sync failed:', err));
    }, 800);
    return () => clearTimeout(timer);
  }, [computedMembers, settings, isHydrated]);

  const runLiveBillingCheck = useCallback(() => {
    if (paymentActionInFlightRef.current || storageReadBlockedRef.current) return;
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
      const nextPayments = [...newTransactions, ...paymentsRef.current];
      paymentsRef.current = nextPayments;
      setPayments(nextPayments);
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
  const markMemberPaid = async (
    memberId: string,
    mode: PaymentMode = 'UPI'
  ): Promise<PaymentReceipt | null> => {
    if (paymentActionInFlightRef.current) return null;
    const targetMember = membersRef.current.find((m) => m.id === memberId);
    if (!targetMember) return null;
    if (targetMember.isArchived) {
      return recordCustomPayment(memberId, Math.max(0, targetMember.dueAmount - (targetMember.advanceCredit || 0)), mode);
    }
    paymentActionInFlightRef.current = true;
    try {
      const currentSettings = settingsRef.current;
      const now = new Date();
      const todayIso = toLocalISODate(now);
    const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
    const timeStr = formatTime(now);
    const currentPeriod = formatMonthYearPeriod(now);
    const currentPeriodLabel = formatShortMonthYear(now);

    const existingAdvance = Math.max(0, Number(targetMember.advanceCredit || 0));
    const planFee = resolveEffectivePlanFee(targetMember.planFee, currentSettings.monthlyFee);
    const discount = typeof targetMember.discount === 'number' && targetMember.discount > 0 ? targetMember.discount : 0;
    const netPlanCharge = Math.max(0, planFee - discount);
    const storedDue = Math.max(0, Number(targetMember.dueAmount || 0));

    const isFrozen = isMemberBillingPaused(targetMember, currentSettings.absentMonthPolicy);
    const preFreezeDue = isFrozen
      ? (typeof targetMember.pausedDueAmount === 'number' ? targetMember.pausedDueAmount : storedDue)
      : storedDue;

    const grossRequired = isFrozen ? preFreezeDue : (storedDue > 0 ? storedDue : netPlanCharge);
    const paymentAmount = Math.max(0, grossRequired - existingAdvance);
    const remainingAdvance = Math.max(0, existingAdvance - grossRequired);
    const settledViaAdvanceCredit = paymentAmount === 0 && grossRequired > 0 && existingAdvance >= grossRequired;
    const prevReceiptSeq = receiptSeqRef.current;
    const receiptNum = paymentAmount > 0 ? reserveReceiptNumber() : undefined;
    // Advance-credit settlements collect nothing, so they must not burn a receipt
    // number — but each still needs its own reference, not one shared placeholder.
    const settlementRef =
      receiptNum || `ADV-${targetMember.id}-${Date.now().toString(36).toUpperCase()}`;

    const durationMonths = resolvePlanDurationMonths(
      targetMember.plan,
      currentSettings,
      targetMember.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(
      targetMember.billingStartDate || targetMember.joinedDate
    );
    const preferredDay =
      currentSettings.dueDatePolicy === '1st of every month'
        ? 1
        : !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0
        ? parsedBase.getDate()
        : 1;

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
        dueDatePolicy: currentSettings.dueDatePolicy,
        preferredDay,
      });

      const advancedCycle = advancePaidCycle({
        nextDueDate: baseAnchor,
        todayIso,
        durationMonths,
        dueDatePolicy: currentSettings.dueDatePolicy,
        preferredDay,
        currentPeriod,
      });
      nextDueStr = advancedCycle.nextDueDate;
      billedPeriod = advancedCycle.billedPeriod;
    } else if (wasAlreadyAdvancedForAccruedDue && !isFrozen && targetMember.nextDueDate) {
      const settledCycleStartIso = rewindDueDate(targetMember.nextDueDate, durationMonths, preferredDay);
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
        : settledViaAdvanceCredit
        ? `${targetMember.plan} settled via Advance Credit`
        : `${targetMember.plan} fee cleared`,
      amount: settledViaAdvanceCredit ? grossRequired : paymentAmount,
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
      isAdvancePayment: false,
      cycleUnitFee: netPlanCharge,
    };

    const nextMembers = membersRef.current.map((m) => {
      if (m.id !== memberId) return m;
      const newTotalPaid = Number(m.totalPaid || 0) + paymentAmount;
      const isAdmissionPaid = resolveAdmissionStatus({
        currentStatus: m.admissionStatus,
        admissionFee: m.admissionFee,
        totalPaid: newTotalPaid,
        remainingDue: 0,
        netPlanFee: netPlanCharge,
        joiningDiscount: m.joiningDiscount,
        planFee,
      });

      return {
        ...m,
        status: 'PAID' as const,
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
    });

    const nextPayments =
      paymentAmount > 0 ? [newPayment, ...paymentsRef.current] : paymentsRef.current;
    const saved = await persistAndCommitState(
      nextMembers,
      nextPayments,
      currentSettings
    );
    if (!saved) {
      receiptSeqRef.current = prevReceiptSeq;
      setReceiptSeq(prevReceiptSeq);
      return null;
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
      ...(settledViaAdvanceCredit ? { subMode: 'Advance Credit' } : {}),
      plan: targetMember.plan,
      periodLabel: currentPeriodLabel,
      validityPeriod,
      gymName: currentSettings.gymName,
      location: currentSettings.gymAddress || currentSettings.location,
      remainingDue: 0,
    };
    } finally {
      paymentActionInFlightRef.current = false;
    }
  };

  // Record Custom / Partial / Overpayment
  const recordCustomPayment = async (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ): Promise<PaymentReceipt | null> => {
    const validAmount = parseMoneyInput(amount, { allowZero: false });
    if (validAmount === null) return null;
    amount = validAmount;
    if (paymentActionInFlightRef.current) return null;
    const targetMember = membersRef.current.find((m) => m.id === memberId);
    if (!targetMember) return null;
    paymentActionInFlightRef.current = true;
    try {
      const currentSettings = settingsRef.current;
      const existingAdvance = Math.max(0, Number(targetMember.advanceCredit || 0));
    const storedDue = Math.max(0, Number(targetMember.dueAmount || 0));
    const computed = targetMember.isArchived
      ? { dueAmount: Math.max(0, storedDue - existingAdvance) }
      : computeMemberDueStatus(targetMember, currentSettings);
    if (targetMember.isArchived && amount > computed.dueAmount) return null;
    const planFee = resolveEffectivePlanFee(targetMember.planFee, currentSettings.monthlyFee);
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
    const currentPeriod = formatMonthYearPeriod(now);
    const currentPeriodLabel = formatShortMonthYear(now);

    const durationMonths = resolvePlanDurationMonths(
      targetMember.plan,
      currentSettings,
      targetMember.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(
      targetMember.billingStartDate || targetMember.joinedDate
    );
    const preferredDay =
      currentSettings.dueDatePolicy === '1st of every month'
        ? 1
        : !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0
        ? parsedBase.getDate()
        : 1;

    let nextDueStr = targetMember.nextDueDate;
    let finalRemainingDue = 0;
    let finalAdvance = 0;
    let finalStatus: PaymentStatus = 'PAID';
    let finalDueStatusText = 'Fees Cleared';
    let finalBilledPeriod = currentPeriod;

    const isFrozen = isMemberBillingPaused(targetMember, currentSettings.absentMonthPolicy);
    const preFreezeDue = isFrozen
      ? (typeof targetMember.pausedDueAmount === 'number' ? targetMember.pausedDueAmount : storedDue)
      : 0;

    let totalCyclesAdvanced = 1;
    let firstCoveredStartIso: string | undefined;
    if (targetMember.isArchived) {
      finalRemainingDue = computed.dueAmount - amount;
      finalStatus = finalRemainingDue > 0 ? 'PARTIAL' : 'PAID';
      finalDueStatusText = 'Archived Member';
      finalBilledPeriod = targetMember.lastBilledPeriod ?? currentPeriod;
    } else if (isFrozen) {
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
          const settledCycleStartIso = rewindDueDate(targetMember.nextDueDate, durationMonths, preferredDay);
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
          cursor = calculateNextDueDate(cursor, durationMonths * extraCycles, currentSettings.dueDatePolicy, preferredDay);
          const lastCoveredStartIso = rewindDueDate(cursor, durationMonths, preferredDay);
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
            const settledCycleStartIso = rewindDueDate(targetMember.nextDueDate, durationMonths, preferredDay);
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
        totalCyclesAdvanced = cyclesCovered;
        firstCoveredStartIso = cursor;
        cursor = calculateNextDueDate(cursor, durationMonths * cyclesCovered, currentSettings.dueDatePolicy, preferredDay);
        const lastCoveredStartIso = rewindDueDate(cursor, durationMonths, preferredDay);
        if (lastCoveredStartIso) {
          const parsedCovered = parseFlexibleDate(lastCoveredStartIso);
          if (!isNaN(parsedCovered.getTime())) {
            finalBilledPeriod = formatMonthYearPeriod(parsedCovered);
          }
        }
        finalAdvance = totalAvailable % netPlanCharge;
        nextDueStr = cursor;
      } else {
        totalCyclesAdvanced = 0;
        finalAdvance = totalAvailable;
      }
      finalDueStatusText = finalAdvance > 0 ? `Advance: ₹${finalAdvance}` : 'Fees Cleared';
    }

    // The persisted calendar format and billing comparisons require a four-digit year.
    if (nextDueStr !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(nextDueStr)) {
      setStorageWarning({ title: 'Invalid Amount', message: 'This amount extends the plan beyond the supported date range. Enter a smaller amount.', type: 'warning' });
      return null;
    }
    const prevReceiptSeq = receiptSeqRef.current;
    const receiptNum = reserveReceiptNumber();
    const status: 'Cleared' | 'Partial' = finalRemainingDue === 0 ? 'Cleared' : 'Partial';
    const effectiveTotalFee = computeEffectiveReceiptTotalFee(
      storedDue,
      computed.dueAmount,
      netPlanCharge,
      amount
    );

    const defaultDetails =
      isFrozen && preFreezeDue > 0
        ? status === 'Cleared'
          ? `${targetMember.plan} paused fee settled`
          : 'Partial payment recorded'
        : computed.dueAmount === 0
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
      isAdvancePayment: isFrozen ? preFreezeDue === 0 : computed.dueAmount === 0,
      cycleUnitFee: netPlanCharge,
    };

    const nextMembers = membersRef.current.map((m) => {
      if (m.id !== memberId) return m;
      const newTotalPaid = Number(m.totalPaid || 0) + amount;
      const isAdmissionPaid = resolveAdmissionStatus({
        currentStatus: m.admissionStatus,
        admissionFee: m.admissionFee,
        totalPaid: newTotalPaid,
        remainingDue: finalRemainingDue,
        netPlanFee: netPlanCharge,
        joiningDiscount: m.joiningDiscount,
        planFee,
      });

      const remainingPausedDue =
        m.isAbsent && typeof m.pausedDueAmount === 'number'
          ? (finalRemainingDue > 0 ? finalRemainingDue : undefined)
          : m.pausedDueAmount;

      return {
        ...m,
        status: isFrozen ? (finalRemainingDue > 0 ? 'PARTIAL' : 'PAID') : finalStatus,
        dueAmount: finalRemainingDue,
        dueStatusText: isFrozen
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
    });

    const nextPayments = [newPayment, ...paymentsRef.current];
    const saved = await persistAndCommitState(
      nextMembers,
      nextPayments,
      settingsRef.current
    );
    if (!saved) {
      receiptSeqRef.current = prevReceiptSeq;
      setReceiptSeq(prevReceiptSeq);
      return null;
    }

    const multiCycleSpanIso =
      !isFrozen && totalCyclesAdvanced > 1 && firstCoveredStartIso
        ? `${formatFullDate(parseFlexibleDate(firstCoveredStartIso))} to ${formatFullDate(
            parseFlexibleDate(nextDueStr || '')
          )}`
        : undefined;
    const validityPeriod =
      multiCycleSpanIso ||
      formatCycleValidityPeriod(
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
      gymName: currentSettings.gymName,
      location: currentSettings.gymAddress || currentSettings.location,
      remainingDue: finalRemainingDue,
    };
    } finally {
      paymentActionInFlightRef.current = false;
    }
  };

  // Refund / Cancel a Payment Transaction
  const refundPayment = async (paymentIdOrReceiptNumber: string, reason = 'Payment refunded by admin'): Promise<boolean> => {
    if (storageReadBlockedRef.current || paymentActionInFlightRef.current) {
      return false;
    }
    const currentPayments = paymentsRef.current;
    const currentMembers = membersRef.current;
    const currentSettings = settingsRef.current;
    const targetTxn = currentPayments.find(
      (p) => p.id === paymentIdOrReceiptNumber || p.receiptNumber === paymentIdOrReceiptNumber
    );
    if (!targetTxn || targetTxn.status === 'Refunded') {
      return false;
    }

    const now = new Date();
    const refundTimeStr = now.toISOString();

    // 1. Adjust target member's financial state first so we know exact post-refund balance
    const updatedMembers = currentMembers.map((m) => {
      if (m.id !== targetTxn.memberId) return m;
      return applyRefundToMember(m, targetTxn, reason, currentSettings, now);
    });
    const updatedTargetMember = updatedMembers.find((m) => m.id === targetTxn.memberId);

    // 2. Mark transaction as Refunded & snapshot post-refund member due for receipt slips
    const updatedPayments = currentPayments.map((p) => {
      if (p.id !== targetTxn.id) return p;
      return {
        ...p,
        status: 'Refunded' as const,
        refundedAt: refundTimeStr,
        refundReason: reason,
        postRefundDue: updatedTargetMember ? updatedTargetMember.dueAmount : undefined,
      };
    });

    return saveChange(updatedMembers, updatedPayments, currentSettings);
  };

  // Add Member (Fixes human-readable joiningDate slicing & canonical ISO billingStartDate)
  const addMember = async (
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
    recurringDiscount: number = 0,
    paidUpToToday: boolean = false
  ): Promise<{ member: Member; receipt: PaymentReceipt | null } | null> => {
    if (paymentActionInFlightRef.current) return null;
    paymentActionInFlightRef.current = true;
    try {
      const now = new Date();
      const prevReceiptSeq = receiptSeqRef.current;
      const prevMemberSeq = memberSeqRef.current;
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

      const effectivePaidUpToToday = Boolean(paidUpToToday) && initialPaid > 0;
      const durationMonths = resolvePlanDurationMonths(plan, settings);
      const { nextDueDate: nextDue, lastBilledPeriod: joinLastBilledPeriod, skipBackdateAccrual } =
        computeInitialJoinSchedule({
          effectiveJoinIso,
          durationMonths,
          dueDatePolicy: settings.dueDatePolicy,
          preferredDay,
          paidUpToToday: effectivePaidUpToToday,
          referenceDate: now,
        });
      const isBackdatedPaidUpJoin =
        effectivePaidUpToToday && effectiveJoinIso < toLocalISODate(now);
      const billingStartIso = isBackdatedPaidUpJoin ? toLocalISODate(now) : effectiveJoinIso;

      const safePlanFee =
        typeof planFee === 'number' && Number.isFinite(planFee) && planFee >= 0
          ? Math.min(MAX_MONEY_AMOUNT, Math.round(planFee))
          : resolveEffectivePlanFee(settings.monthlyFee, 500);
      const safeAdmissionFee =
        typeof admissionFee === 'number' && Number.isFinite(admissionFee) && admissionFee >= 0
          ? Math.min(MAX_MONEY_AMOUNT, Math.round(admissionFee))
          : 0;
      const safeDiscount =
        typeof discount === 'number' && Number.isFinite(discount) && discount >= 0
          ? Math.min(MAX_MONEY_AMOUNT, Math.round(discount))
          : 0;
      const safeInitialPaid =
        typeof initialPaid === 'number' && Number.isFinite(initialPaid) && initialPaid >= 0
          ? Math.min(MAX_MONEY_AMOUNT, Math.round(initialPaid))
          : 0;
      const safeRecurringDiscount =
        typeof recurringDiscount === 'number' &&
        Number.isFinite(recurringDiscount) &&
        recurringDiscount >= 0
          ? Math.min(MAX_MONEY_AMOUNT, Math.round(recurringDiscount))
          : 0;
      const finalPlanFee = safePlanFee;
      const finalAdmissionFee = safeAdmissionFee;
      const finalDiscount = safeDiscount;
      const finalInitialPaid = safeInitialPaid;
      const finalRecurringDiscount = safeRecurringDiscount;

      const totalInitialDue = Math.max(0, finalPlanFee + finalAdmissionFee - finalDiscount);
      const remainingDue = Math.max(0, totalInitialDue - finalInitialPaid);
      const advanceCredit = Math.max(0, finalInitialPaid - totalInitialDue);

      let initialStatus: Member['status'] = 'PENDING';
      let dueStatusText = 'Due Today';
      if (remainingDue === 0) {
        initialStatus = 'PAID';
        dueStatusText = advanceCredit > 0 ? `Advance: ₹${advanceCredit}` : 'Fees Cleared';
      } else if (finalInitialPaid > 0) {
        initialStatus = 'PARTIAL';
        dueStatusText = `₹${remainingDue} remaining`;
      } else {
        dueStatusText = `Due ₹${remainingDue}`;
      }

      let receipt: PaymentReceipt | null = null;
      const historyList: MemberHistoryItem[] = [];
      const fullNowDateStr = `${formatDate(now)} ${now.getFullYear()}`;

      let initialPaymentTxn: PaymentTransaction | null = null;
      if (finalInitialPaid > 0) {
        const receiptNum = reserveReceiptNumber();
        const timeStr = formatTime(now);

        const historyItem: MemberHistoryItem = {
          id: generateUniqueId('HIS'),
          monthYear: formatMonthYearPeriod(now),
          date: fullNowDateStr,
          status: initialStatus === 'PAID' ? 'Cleared' : 'Partial',
          details: `Initial payment (${plan}${finalAdmissionFee > 0 ? ' + Admission' : ''})`,
          amount: finalInitialPaid,
          receiptNumber: receiptNum,
          mode,
          totalFee: totalInitialDue,
          remainingBalance: remainingDue,
          planName: plan,
        };
        historyList.push(historyItem);

        initialPaymentTxn = {
          id: generateUniqueId('TXN'),
          receiptNumber: receiptNum,
          memberId,
          memberName: name.trim(),
          memberPhone: phone.trim(),
          memberInitials: initials,
          amount: finalInitialPaid,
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
          previousNextDueDate: billingStartIso,
          previousLastBilledPeriod: isBackdatedPaidUpJoin
            ? formatMonthYearPeriod(now)
            : formatMonthYearPeriod(parsedJoinDate),
          isAdvancePayment: false,
          cycleUnitFee: Math.max(0, finalPlanFee - finalDiscount),
        };

        const cycleStart = parseFlexibleDate(billingStartIso);
        const cycleEnd = parseFlexibleDate(nextDue);
        const validityPeriod =
          !isNaN(cycleStart.getTime()) && !isNaN(cycleEnd.getTime())
            ? `${formatFullDate(cycleStart)} to ${formatFullDate(cycleEnd)}`
            : undefined;

        receipt = {
          receiptNumber: receiptNum,
          date: fullNowDateStr,
          time: timeStr,
          memberName: name.trim(),
          phone: phone.trim(),
          memberId,
          amount: finalInitialPaid,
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
        planFee: finalPlanFee,
        totalPaid: finalInitialPaid,
        joinedDate: displayJoinDate,
        admissionFee: finalAdmissionFee,
        admissionStatus: resolveAdmissionStatus({
          currentStatus: 'Pending',
          admissionFee: finalAdmissionFee,
          totalPaid: finalInitialPaid,
          remainingDue,
          netPlanFee: Math.max(0, finalPlanFee - finalDiscount),
          joiningDiscount: finalDiscount,
          planFee: finalPlanFee,
        }),
        photoUri,
        discount: Math.max(0, Math.min(finalPlanFee > 0 ? finalPlanFee - 1 : 0, finalRecurringDiscount || 0)),
        discountExplicit: finalRecurringDiscount > 0 ? true : undefined,
        joiningDiscount: finalDiscount > 0 ? finalDiscount : undefined,
        advanceCredit: advanceCredit > 0 ? advanceCredit : undefined,
        billingStartDate: billingStartIso,
        nextDueDate: nextDue,
        planDurationMonths: durationMonths,
        lastBilledPeriod: joinLastBilledPeriod,
        updatedAt: now.toISOString(),
        history: historyList,
      };

      let memberToInsert = newMember;
      const rolloverTxns: PaymentTransaction[] = [];
      if (!skipBackdateAccrual && effectiveJoinIso < toLocalISODate(now) && nextDue <= toLocalISODate(now)) {
        const { updatedMembers, newTransactions } = processRecurringBilling(
          [newMember],
          settings,
          () => reserveReceiptNumber()
        );
        if (updatedMembers[0]) {
          memberToInsert = updatedMembers[0];
        }
        if (newTransactions.length > 0) {
          rolloverTxns.push(...newTransactions);
        }
      }

      const nextMembers = [memberToInsert, ...membersRef.current];
      const nextPayments = [
        ...rolloverTxns,
        ...(initialPaymentTxn ? [initialPaymentTxn] : []),
        ...paymentsRef.current,
      ];
      const saved = await persistAndCommitState(
        nextMembers,
        nextPayments,
        settingsRef.current
      );
      if (!saved) {
        receiptSeqRef.current = prevReceiptSeq;
        setReceiptSeq(prevReceiptSeq);
        memberSeqRef.current = prevMemberSeq;
        setMemberSeq(prevMemberSeq);
        return null;
      }

      return { member: memberToInsert, receipt };
    } finally {
      paymentActionInFlightRef.current = false;
    }
  };

  const updateMemberPhoto = async (memberId: string, photoUri?: string) => {
    if (!membersRef.current.some(m => m.id === memberId)) return false;
    const updatedAt = new Date().toISOString();
    const nextMembers = membersRef.current.map((m) =>
      m.id === memberId ? { ...m, photoUri, updatedAt } : m
    );
    return saveChange(nextMembers);
  };

  const updateMember = async (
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
  ): Promise<boolean> => {
    const target = membersRef.current.find((m) => m.id === memberId);
    if (!target) return false;

    if (target.isArchived && (updates.plan !== target.plan ||
        (updates.planDurationMonths && updates.planDurationMonths !== resolvePlanDurationMonths(
          target.plan, settingsRef.current, target.planDurationMonths)))) return false;
    const trimmedName = updates.fullName.trim();
    if (!trimmedName) return false;

    const cleanedPhone = updates.phone ? getStandardIndian10Digit(updates.phone.trim()) : '';
    if (cleanedPhone && findDuplicatePhoneMember(membersRef.current, cleanedPhone, memberId)) {
      return false;
    }

    const now = new Date();
    const updatedTarget = computeMemberEditUpdate(target, updates, settings, now);
    const updatedMembers = membersRef.current.map((m) =>
      m.id === memberId ? updatedTarget : m
    );

    const updatedPayments = paymentsRef.current.map((p) => {
      if (p.memberId !== memberId) return p;
      return {
        ...p,
        memberName: updatedTarget.fullName,
        memberPhone: updatedTarget.phone,
      };
    });

    return saveChange(updatedMembers, updatedPayments, settingsRef.current);
  };

  const deleteMember = async (memberId: string, purgePayments = false): Promise<boolean> => {
    const currentMembers = membersRef.current;
    const currentPayments = paymentsRef.current;
    const idx = currentMembers.findIndex((m) => m.id === memberId);
    if (idx === -1) return false;

    const toDelete = currentMembers[idx];

    if (!purgePayments) {
      // Archive member instead of permanent deletion so payment history stays linked
      const nextMembers = currentMembers.map((m) =>
        m.id === memberId
          ? { ...m, isArchived: true, updatedAt: new Date().toISOString() }
          : m
      );
      if (!await saveChange(nextMembers, currentPayments)) return false;
      setDeletedBackup({ member: toDelete, index: idx, purgedPayments: [] });
      return true;
    }

    const purged = currentPayments.filter((p) => p.memberId === memberId);
    const nextMembers = currentMembers.filter((m) => m.id !== memberId);
    const nextPayments = currentPayments.filter((p) => p.memberId !== memberId);
    if (!await saveChange(nextMembers, nextPayments)) return false;
    setDeletedBackup({ member: toDelete, index: idx, purgedPayments: purged });
    return true;
  };

  const undoDeleteMember = async (): Promise<boolean> => {
    if (!deletedBackup) return false;
    const { member, index, purgedPayments } = deletedBackup;

    const currentMembers = membersRef.current;
    const cleanPhone = member.phone ? getStandardIndian10Digit(member.phone.trim()) : '';
    if (cleanPhone && findDuplicatePhoneMember(currentMembers, cleanPhone, member.id)) {
      return false;
    }

    const existsInList = currentMembers.some((m) => m.id === member.id);
    let nextMembers: Member[];
    if (existsInList) {
      nextMembers = applyUndoArchiveMember(currentMembers, member);
    } else {
      const copy = [...currentMembers];
      copy.splice(Math.min(index, copy.length), 0, { ...member, isArchived: false });
      nextMembers = copy;
    }

    const nextPayments =
      purgedPayments.length > 0 ? [...purgedPayments, ...paymentsRef.current] : paymentsRef.current;
    if (!await saveChange(nextMembers, nextPayments)) return false;

    setDeletedBackup(null);
    return true;
  };

  const unarchiveMember = async (memberId: string): Promise<boolean> => {
    const target = membersRef.current.find((m) => m.id === memberId);
    if (!target) return false;

    const cleanPhone = target.phone ? getStandardIndian10Digit(target.phone.trim()) : '';
    if (cleanPhone && findDuplicatePhoneMember(membersRef.current, cleanPhone, memberId)) {
      return false;
    }

    const now = new Date();
    const nextMembers = membersRef.current.map((m) =>
      m.id === memberId ? restoreArchivedMember(m, settingsRef.current, now) : m
    );
    return saveChange(nextMembers, paymentsRef.current, settingsRef.current);
  };

  // Waive Member Fee (Preserves Pending admissionStatus while advancing cycle cleanly)
  const waiveMemberFee = async (memberId: string, reason = 'Fee waived by admin'): Promise<boolean> => {
    const target = membersRef.current.find((m) => m.id === memberId);
    if (!target) return false;

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const computed = computeMemberDueStatus(target, settings, now);
    const waivedAmount = computed.dueAmount > 0 ? computed.dueAmount : target.dueAmount;

    // If nothing is owed and nextDueDate is already in the future, do not advance or waive anything
    if (waivedAmount === 0 && (!target.nextDueDate || target.nextDueDate > todayIso)) {
      return false;
    }

    const nextMembers = membersRef.current.map((m) =>
      m.id === memberId ? applyWaiveToMember(m, reason, settings, now) : m
    );
    return saveChange(nextMembers, paymentsRef.current, settingsRef.current);
  };

  // Mark a single missed/past pending billing cycle as Absent (₹0 charged, preserves other months & admission)
  const markPastCycleAbsent = async (
    memberId: string,
    periodLabel: string,
    cycleAmount: number
  ): Promise<boolean> => {
    const target = membersRef.current.find((m) => m.id === memberId);
    if (!target) return false;

    const now = new Date();
    const nextMembers = membersRef.current.map((m) =>
      m.id === memberId
        ? applyMarkPastCycleAbsent(
            m,
            { periodLabel, amount: cycleAmount },
            settingsRef.current,
            now
          )
        : m
    );
    return saveChange(nextMembers, paymentsRef.current, settingsRef.current);
  };

  // Silently wipes accidental due with ZERO payment/waiver record and returns pre-wipe snapshot for Undo
  const wipeMemberDue = async (memberId: string): Promise<Member | null> => {
    const target = membersRef.current.find((m) => m.id === memberId);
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

    const nextMembers = membersRef.current.map((m) =>
      m.id === memberId ? applyWipeDueToMember(m, settings, now) : m
    );
    if (!await saveChange(nextMembers)) return null;
    undoVersions.current.set(snapshot, nextMembers.find(m => m.id === memberId)!);

    return snapshot;
  };

  // Silently wipes accidental advance credit or extra advance cycle with ZERO record and returns snapshot for Undo
  const wipeMemberAdvance = async (
    memberId: string
  ): Promise<{ snapshot: Member; wipedLabel: string } | null> => {
    const currentMembers = membersRef.current;
    const currentSettings = settingsRef.current;
    const target = currentMembers.find((m) => m.id === memberId);
    if (!target) return null;

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const computed = computeMemberDueStatus(target, currentSettings, now);
    if (computed.dueAmount > 0 || target.dueAmount > 0) return null;

    const existingAdvance =
      typeof target.advanceCredit === 'number' && target.advanceCredit > 0
        ? target.advanceCredit
        : 0;
    const durationMonths = resolvePlanDurationMonths(
      target.plan,
      currentSettings,
      target.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(target.billingStartDate || target.joinedDate);
    const preferredDay =
      currentSettings.dueDatePolicy === '1st of every month'
        ? 1
        : !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0
        ? parsedBase.getDate()
        : undefined;
    const rewoundOnce = target.nextDueDate
      ? rewindDueDate(target.nextDueDate, durationMonths, preferredDay)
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

    const isFrozen = isMemberBillingPaused(target, currentSettings.absentMonthPolicy);
    const nextDueDateUpdated = existingAdvance > 0 ? target.nextDueDate : rewoundOnce;
    let rewoundLastBilledPeriod = target.lastBilledPeriod;
    if (existingAdvance <= 0 && rewoundOnce) {
      const prevCycleStart = rewindDueDate(rewoundOnce, durationMonths, preferredDay);
      if (prevCycleStart) {
        const parsedPrev = parseFlexibleDate(prevCycleStart);
        if (!isNaN(parsedPrev.getTime())) {
          rewoundLastBilledPeriod = formatMonthYearPeriod(parsedPrev);
        }
      }
    }
    const wipedLabel =
      existingAdvance > 0 ? `Advance ₹${existingAdvance}` : 'Queued advance cycle';

    const nextMembers = currentMembers.map((m) => {
      if (m.id !== memberId) return m;
      return {
        ...m,
        advanceCredit: existingAdvance > 0 ? undefined : m.advanceCredit,
        nextDueDate: nextDueDateUpdated,
        lastBilledPeriod: rewoundLastBilledPeriod,
        dueStatusText: isFrozen ? 'Absent (Fee Paused by Policy)' : 'Fees Cleared',
        updatedAt: now.toISOString(),
      };
    });
    if (!await saveChange(nextMembers)) return null;
    undoVersions.current.set(snapshot, nextMembers.find(m => m.id === memberId)!);

    return { snapshot, wipedLabel };
  };

  const restoreMemberSnapshot = async (snapshot: Member): Promise<boolean> => {
    if (!snapshot || !snapshot.id) return false;
    const expected = undoVersions.current.get(snapshot);
    if (!expected || !membersRef.current.includes(expected)) return false;
    const nextMembers = membersRef.current.map((m) => (m.id === snapshot.id ? snapshot : m));
    return saveChange(nextMembers, paymentsRef.current, settingsRef.current);
  };

  // Toggle Member Absent (Preserves pausedDueAmount and handles short vs full pauses fairly)
  const toggleMemberAbsent = async (memberId: string): Promise<boolean> => {
    const target = membersRef.current.find((m) => m.id === memberId);
    if (!target) return false;

    const now = new Date();
    const nextMembers = membersRef.current.map((m) =>
      m.id === memberId ? applyToggleMemberAbsent(m, settingsRef.current, now) : m
    );
    return saveChange(nextMembers, paymentsRef.current, settingsRef.current);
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

    const seenRestoredMemberIds = new Set<string>();
    const safeInputMembers = backup.members.filter((m): m is Member => {
      if (
        !m ||
        typeof m !== 'object' ||
        Array.isArray(m) ||
        (typeof m.id !== 'string' &&
          typeof m.fullName !== 'string' &&
          typeof (m as { name?: unknown }).name !== 'string')
      ) {
        return false;
      }
      const idKey = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : '';
      if (idKey) {
        if (seenRestoredMemberIds.has(idKey)) return false;
        seenRestoredMemberIds.add(idKey);
      }
      return true;
    });
    const seenRestoredPaymentIds = new Set<string>();
    const safeInputPayments = backup.payments.filter((p): p is PaymentTransaction => {
      if (
        !p ||
        typeof p !== 'object' ||
        Array.isArray(p) ||
        (typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount < 0)
      ) {
        return false;
      }
      const idKey = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : '';
      if (idKey) {
        if (seenRestoredPaymentIds.has(idKey)) return false;
        seenRestoredPaymentIds.add(idKey);
      }
      return true;
    });

    if (safeInputMembers.length !== backup.members.length || safeInputPayments.length !== backup.payments.length) {
      throw new Error('Invalid or duplicate member or payment records. Restore cancelled.');
    }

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
        await persistPreRestoreSafetySnapshot(async () => {
          await streamExportBackupToLocalFile(DB_PRE_RESTORE_FILE_URI, preRestoreEnvelope);
        });
      } else {
        await persistPreRestoreSafetySnapshot(() =>
          AsyncStorage.setItem(STORAGE_KEY_PRE_RESTORE, JSON.stringify(preRestoreEnvelope))
        );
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
            const safeLocalUri = await migrateLegacyAvatarToPersistentFile(safePhoto);
            return { ...m, photoUri: safeLocalUri };
          }
          const fileUri = await persistBase64AvatarToFile(safePhoto);
          if (!fileUri) throw new Error('Could not save a member photo. Restore cancelled.');
          return {
            ...m,
            photoUri: fileUri,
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

    let rollingReceiptSeq = safeReceiptSeq;
    const { updatedMembers, newTransactions } = processRecurringBilling(
      migrated.members,
      mergedSettings,
      () => {
        const cur = rollingReceiptSeq;
        rollingReceiptSeq = cur + 1;
        return generateReceiptNumber(cur, getGymPrefix(mergedSettings.gymName));
      }
    );

    const finalPayments =
      newTransactions.length > 0
        ? [...newTransactions, ...migrated.payments]
        : migrated.payments;

    const coordinator = getPersistenceCoordinator();
    coordinator.cancelPendingDebounced();

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: mergedSettings,
      members: updatedMembers,
      payments: finalPayments,
      receiptSeq: rollingReceiptSeq,
      memberSeq: safeMemberSeq,
    };

    const persisted = await enqueueEnvelopeWrite(envelope, true, true);
    if (!persisted) {
      throw new Error(
        'Backup could not be saved to device storage. Please verify free storage space and try again.'
      );
    }

    storageReadBlockedRef.current = false;
    coordinator.setReadBlocked(false);
    skipNextAutoSyncRef.current = true;
    receiptSeqRef.current = rollingReceiptSeq;
    setReceiptSeq(rollingReceiptSeq);
    memberSeqRef.current = safeMemberSeq;
    setMemberSeq(safeMemberSeq);
    membersRef.current = updatedMembers;
    paymentsRef.current = finalPayments;
    settingsRef.current = mergedSettings;
    setDeletedBackup(null);
    setMembers(updatedMembers);
    setPayments(finalPayments);
    setSettings(mergedSettings);
    await AsyncStorage.setItem(STORAGE_KEY_SETUP_ONBOARDING_DONE, 'true').catch(() => {});
    return {
      membersCount: updatedMembers.length,
      paymentsCount: finalPayments.length,
    };
  };

  const runRestore = async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (paymentActionInFlightRef.current) throw new Error('A save is in progress. Please retry.');
    paymentActionInFlightRef.current = true;
    try {
      return await operation();
    } finally {
      paymentActionInFlightRef.current = false;
    }
  };

  // Safe Database Restore (Normalizes v1/v2/v3 schemas, batches avatar writes, yields UI, writes atomically)
  const restoreBackup = async (rawBackup: GymBackupData): Promise<boolean> => {
    return runRestore(async () => {
      const backup = normalizeBackupPayload(rawBackup, true);
      await applyRestoredBackup(backup, false);
      return true;
    });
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
      if (!persistedUri) throw new Error('Could not save a member photo. Restore cancelled.');
      return {
        ...m,
        photoUri: persistedUri,
      };
    };

    return runRestore(async () => {
      const parsedBackup = await streamParseBackupFileUri(fileUri, {
        transformMember: persistAvatar,
        onProgress,
      });
      return applyRestoredBackup(parsedBackup, true);
    });
  };

  const updateSettings = useCallback(async (newSettings: Partial<GymSettings>) => {
      const prev = settingsRef.current;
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
        const explicitMonthly = newSettings.plans.find((p) => p.durationMonths === 1);
        const firstPlan = newSettings.plans[0];
        if (explicitMonthly) {
          updated.monthlyFee = explicitMonthly.fee;
        } else if (firstPlan) {
          updated.monthlyFee = Math.round(
            firstPlan.fee / Math.max(1, firstPlan.durationMonths || 1)
          );
        }
        const p2 = newSettings.plans.find((p) => p.durationMonths === 3) || newSettings.plans[1];
        if (p2) updated.quarterlyFee = p2.fee;
      }
      return saveChange(membersRef.current, paymentsRef.current, updated);
  }, [saveChange]);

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
        markPastCycleAbsent,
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
  markMemberPaid: async () => null,
  recordCustomPayment: async () => null,
  refundPayment: async () => false,
  addMember: async () => null,
  updateMemberPhoto: async () => false,
  updateMember: async () => false,
  deleteMember: async () => false,
  unarchiveMember: async () => false,
  undoDeleteMember: async () => false,
  hasDeletedMemberToUndo: false,
  waiveMemberFee: async () => false,
  markPastCycleAbsent: async () => false,
  wipeMemberDue: async () => null,
  wipeMemberAdvance: async () => null,
  restoreMemberSnapshot: async () => false,
  toggleMemberAbsent: async () => false,
  exportBackup: async () => ({} as GymBackupData),
  exportBackupToFile: async () => {},
  restoreBackup: async () => false,
  restoreBackupFromFile: async () => ({ membersCount: 0, paymentsCount: 0 }),
  updateSettings: async () => false,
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