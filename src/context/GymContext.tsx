import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import {
  Member,
  MemberHistoryItem,
  PaymentTransaction,
  GymSettings,
  GymPlanConfig,
  FinancialStats,
  PaymentReceipt,
  PaymentMode,
  GymBackupData,
  DatabaseEnvelope,
  SyncStatusState,
  GoogleAuthUser,
} from '../types';
import {
  formatDate,
  formatTime,
  generateReceiptNumber,
  toLocalISODate,
} from '../utils/format';
import {
  migrateToV3,
  calculateNextDueDate,
  parseFlexibleDate,
  resolvePlanDurationMonths,
} from '../utils/migrations';
import {
  PendingSyncQueue,
  loadPendingSyncQueue,
  savePendingSyncQueue,
  getPendingSyncCount,
  loadLastSyncedTimestamp,
  performBackgroundSync,
  pullCloudBackupFromFirestore,
} from '../services/syncService';
import { signOutNativeGoogle } from '../services/nativeGoogleAuth';

const STORAGE_KEY_DATABASE_V3 = '@royal_gym_database_v3';
const STORAGE_KEY_MEMBERS = '@royal_gym_members_v2';
const STORAGE_KEY_PAYMENTS = '@royal_gym_payments_v2';
const STORAGE_KEY_SETTINGS = '@royal_gym_settings_v2';
const STORAGE_KEY_RECEIPT_SEQ = '@royal_gym_receipt_seq_v2';
const STORAGE_KEY_MEMBER_SEQ = '@royal_gym_member_seq_v2';

// Persistent storage keys for 1-Time Google Onboarding & Cloud Auth
export const STORAGE_KEY_GOOGLE_ONBOARDING_DONE = '@royal_gym_google_onboarding_done_v1';
export const STORAGE_KEY_GOOGLE_USER = '@royal_gym_google_user_v1';

// Zero-default-data state as required by Critical Architecture Rule #2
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
  gymName: 'Royal Gym',
  location: 'Main Road, Bokaro',
  gymAddress: 'Main Road, Bokaro',
  ownerName: 'Gym Admin',
  phone: '9826012345',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 800,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate:
    'Hello {name}, reminder from {gym} for your pending fee of {amount}. Please clear it at your earliest. Thank you!',
  isPasscodeEnabled: false,
  plans: DEFAULT_PLANS,
};

export const computeMemberDueStatus = (
  member: Member,
  settings: GymSettings
): {
  dueStatusText: string;
  status: 'PAID' | 'PENDING' | 'PARTIAL';
  dueAmount: number;
  isOverdue: boolean;
  daysRemainingOrOverdue: number;
} => {
  if (member.isArchived) {
    return {
      dueStatusText: 'Archived Member',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    };
  }

  // Absent Month Policy: freeze dues when member is marked absent
  if (settings.absentMonthPolicy && member.isAbsent) {
    return {
      dueStatusText: 'Absent (Fee Paused by Policy)',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    };
  }

  const now = new Date();
  const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let targetDueDate: Date;
  if (member.nextDueDate) {
    targetDueDate = parseFlexibleDate(member.nextDueDate);
  } else {
    const parsedJoined = parseFlexibleDate(member.joinedDate || member.billingStartDate || '');
    const dueDay = !isNaN(parsedJoined.getDate()) && parsedJoined.getDate() > 0 ? parsedJoined.getDate() : 1;
    const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    targetDueDate = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, daysInThisMonth));
  }

  const targetZero = new Date(targetDueDate.getFullYear(), targetDueDate.getMonth(), targetDueDate.getDate());
  const diffTime = todayZero.getTime() - targetZero.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (member.dueAmount > 0) {
    if (diffDays > 0) {
      return {
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: member.dueAmount,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      };
    } else if (diffDays === 0) {
      return {
        dueStatusText: 'Due today',
        status: 'PENDING',
        dueAmount: member.dueAmount,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    } else {
      const daysLeft = Math.abs(diffDays);
      return {
        dueStatusText: `Due in ${daysLeft} day${daysLeft > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: member.dueAmount,
        isOverdue: false,
        daysRemainingOrOverdue: daysLeft,
      };
    }
  }

  if (diffDays > 0) {
    const effectiveDue = Math.max(0, member.planFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return {
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      };
    } else {
      return {
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    }
  } else if (diffDays === 0) {
    const effectiveDue = Math.max(0, member.planFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return {
        dueStatusText: 'Due today',
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    } else {
      return {
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    }
  } else {
    const daysLeft = Math.abs(diffDays);
    return {
      dueStatusText:
        (member.advanceCredit || 0) > 0 ? `Advance: ₹${member.advanceCredit}` : 'Fees Cleared',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: daysLeft,
    };
  }
};

export const parsePaymentDate = (
  p: PaymentTransaction
): { date: Date; confidence: 'exact' | 'legacy' | 'unknown' } => {
  if (p.createdAt) {
    const d = new Date(p.createdAt);
    if (!isNaN(d.getTime())) {
      return { date: d, confidence: 'exact' };
    }
  }

  if (p.dateStr === 'Today' || p.dateGroup === 'TODAY') {
    return { date: new Date(), confidence: 'legacy' };
  }
  if (p.dateStr === 'Yesterday' || p.dateGroup === 'YESTERDAY') {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return { date: d, confidence: 'legacy' };
  }

  if (p.dateStr) {
    const parsed = parseFlexibleDate(p.dateStr);
    if (!isNaN(parsed.getTime())) {
      return { date: parsed, confidence: 'legacy' };
    }
  }

  return { date: new Date(1970, 0, 1), confidence: 'unknown' };
};

export interface BillingAccrualResult {
  updatedMembers: Member[];
  newTransactions: PaymentTransaction[];
}

export const processRecurringBilling = (
  currentMembers: Member[],
  currentSettings: GymSettings,
  reserveReceiptFn: () => string
): BillingAccrualResult => {
  const now = new Date();
  const todayStr = toLocalISODate(now);
  const currentPeriod = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  let hasChanges = false;
  const newTxns: PaymentTransaction[] = [];

  const updatedMembers = currentMembers.map((m) => {
    if (m.isArchived) return m;
    if (currentSettings.absentMonthPolicy && m.isAbsent) return m;
    if (!m.nextDueDate || m.nextDueDate > todayStr) return m;
    if (m.lastBilledPeriod === currentPeriod) return m;
    if (m.waivedPeriods && m.waivedPeriods.includes(currentPeriod)) return m;

    hasChanges = true;
    const planFee = typeof m.planFee === 'number' && m.planFee > 0 ? m.planFee : 500;
    const advance = typeof m.advanceCredit === 'number' && m.advanceCredit > 0 ? m.advanceCredit : 0;

    const preferredDay = parseFlexibleDate(m.joinedDate).getDate();
    let newNextDueDate = calculateNextDueDate(
      m.nextDueDate,
      m.planDurationMonths || 1,
      currentSettings.dueDatePolicy,
      preferredDay
    );
    if (newNextDueDate <= todayStr) {
      newNextDueDate = calculateNextDueDate(
        todayStr,
        m.planDurationMonths || 1,
        currentSettings.dueDatePolicy,
        preferredDay
      );
    }

    if (advance >= planFee) {
      const remainingAdvance = advance - planFee;
      const receiptNumber = reserveReceiptFn();
      const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;

      const historyItem: MemberHistoryItem = {
        id: `H-ADV-${Date.now()}-${m.id}`,
        monthYear: currentPeriod,
        date: fullDateStr,
        status: 'Cleared',
        details: `${formatDate(now)} • Auto-Renewal via Advance Credit (₹${planFee})`,
        amount: planFee,
        totalFee: planFee,
        remainingBalance: 0,
        mode: 'UPI',
        planName: m.plan,
        receiptNumber,
      };

      const autoTxn: PaymentTransaction = {
        id: `TXN-ADV-${Date.now()}-${m.id}`,
        receiptNumber,
        memberId: m.id,
        memberName: m.fullName,
        memberPhone: m.phone,
        memberInitials: m.initials,
        amount: planFee,
        totalFee: planFee,
        mode: 'UPI',
        subMode: 'Advance Credit',
        planName: m.plan,
        periodLabel: now.toLocaleString('en-US', { month: 'short', year: 'numeric' }),
        dateGroup: 'TODAY',
        dateStr: fullDateStr,
        time: formatTime(now),
        status: 'Completed',
        remainingBalance: 0,
        createdAt: now.toISOString(),
        dateConfidence: 'exact',
      };
      newTxns.push(autoTxn);

      return {
        ...m,
        dueAmount: 0,
        advanceCredit: remainingAdvance > 0 ? remainingAdvance : undefined,
        status: 'PAID' as const,
        dueStatusText: remainingAdvance > 0 ? `Advance: ₹${remainingAdvance}` : 'Fees Cleared',
        totalPaid: m.totalPaid + planFee,
        lastBilledPeriod: currentPeriod,
        nextDueDate: newNextDueDate,
        billingStartDate: todayStr,
        updatedAt: now.toISOString(),
        history: [historyItem, ...(m.history || [])],
      };
    } else {
      const effectiveCharge = planFee - advance;
      const totalDue = m.dueAmount + effectiveCharge;
      const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;

      const historyItem: MemberHistoryItem = {
        id: `H-ACCRUE-${Date.now()}-${m.id}`,
        monthYear: currentPeriod,
        date: fullDateStr,
        status: 'Pending',
        details: `${formatDate(now)} • Plan Fee Accrued for ${currentPeriod} (₹${planFee}${
          advance > 0 ? ` - ₹${advance} Advance Applied` : ''
        })`,
        amount: 0,
        totalFee: totalDue,
        remainingBalance: totalDue,
        mode: 'UPI',
        planName: m.plan,
      };

      return {
        ...m,
        dueAmount: totalDue,
        advanceCredit: undefined,
        status: 'PENDING' as const,
        dueStatusText: `Due ₹${totalDue}`,
        lastBilledPeriod: currentPeriod,
        nextDueDate: newNextDueDate,
        billingStartDate: todayStr,
        updatedAt: now.toISOString(),
        history: [historyItem, ...(m.history || [])],
      };
    }
  });

  return {
    updatedMembers: hasChanges ? updatedMembers : currentMembers,
    newTransactions: newTxns,
  };
};

interface GymContextType {
  members: Member[];
  payments: PaymentTransaction[];
  settings: GymSettings;
  stats: FinancialStats;
  syncState: SyncStatusState;
  googleUser: GoogleAuthUser | null;
  isGoogleOnboardingDone: boolean;
  isHydrated: boolean;
  loginWithGoogle: (user?: GoogleAuthUser) => Promise<void>;
  skipGoogleLogin: () => Promise<void>;
  logoutGoogle: () => Promise<void>;
  markMemberPaid: (memberId: string, mode?: PaymentMode) => PaymentReceipt | null;
  recordCustomPayment: (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ) => PaymentReceipt | null;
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
    discount?: number
  ) => { member: Member; receipt: PaymentReceipt | null };
  updateMemberPhoto: (memberId: string, photoUri?: string) => void;
  deleteMember: (memberId: string, purgePayments?: boolean) => boolean;
  undoDeleteMember: () => boolean;
  hasDeletedMemberToUndo: boolean;
  waiveMemberFee: (memberId: string, reason?: string) => boolean;
  toggleMemberAbsent: (memberId: string) => boolean;
  exportBackup: () => Promise<GymBackupData>;
  restoreBackup: (backup: GymBackupData) => Promise<boolean>;
  updateSettings: (newSettings: Partial<GymSettings>) => void;
  resetToSampleData: () => void;
  triggerManualSync: () => Promise<boolean>;
  restoreFromCloud: () => Promise<{ membersCount: number; paymentsCount: number } | null>;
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

  // Google Auth & 1-Time Onboarding state
  const [googleUser, setGoogleUser] = useState<GoogleAuthUser | null>(null);
  const [isGoogleOnboardingDone, setIsGoogleOnboardingDone] = useState<boolean>(false);

  // Offline-first background sync queue & state
  const [syncQueue, setSyncQueue] = useState<PendingSyncQueue>({
    memberIds: [],
    paymentIds: [],
    settingsDirty: false,
  });
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | undefined>(undefined);
  const [lastSyncError, setLastSyncError] = useState<string | undefined>(undefined);

  const receiptSeqRef = useRef(1001);
  const memberSeqRef = useRef(101);
  const syncInFlightRef = useRef(false);

  useEffect(() => {
    receiptSeqRef.current = receiptSeq;
  }, [receiptSeq]);

  useEffect(() => {
    memberSeqRef.current = memberSeq;
  }, [memberSeq]);

  const enqueueSyncItems = useCallback(
    (items: {
      memberIds?: string[];
      paymentIds?: string[];
      settingsDirty?: boolean;
      deletedMemberIds?: string[];
      deletedPaymentIds?: string[];
      unDeleteMemberIds?: string[];
      unDeletePaymentIds?: string[];
    }) => {
      setSyncQueue((prev) => {
        const nextDeletedMembers = (prev.deletedMemberIds || []).filter(
          (id) => !(items.unDeleteMemberIds || []).includes(id)
        );
        const nextDeletedPayments = (prev.deletedPaymentIds || []).filter(
          (id) => !(items.unDeletePaymentIds || []).includes(id)
        );

        const next: PendingSyncQueue = {
          memberIds: Array.from(new Set([...prev.memberIds, ...(items.memberIds || [])])),
          paymentIds: Array.from(new Set([...prev.paymentIds, ...(items.paymentIds || [])])),
          settingsDirty: prev.settingsDirty || Boolean(items.settingsDirty),
          deletedMemberIds: Array.from(
            new Set([...nextDeletedMembers, ...(items.deletedMemberIds || [])])
          ),
          deletedPaymentIds: Array.from(
            new Set([...nextDeletedPayments, ...(items.deletedPaymentIds || [])])
          ),
        };
        savePendingSyncQueue(next);
        return next;
      });
    },
    []
  );

  const reserveReceiptNumber = (): string => {
    const current = receiptSeqRef.current;
    receiptSeqRef.current = current + 1;
    setReceiptSeq(current + 1);
    AsyncStorage.setItem(STORAGE_KEY_RECEIPT_SEQ, String(current + 1)).catch(() => {});
    return generateReceiptNumber(current, 'RG');
  };

  const reserveMemberId = (): string => {
    const current = memberSeqRef.current;
    memberSeqRef.current = current + 1;
    setMemberSeq(current + 1);
    AsyncStorage.setItem(STORAGE_KEY_MEMBER_SEQ, String(current + 1)).catch(() => {});
    return `M-${current}`;
  };

  // Load from AsyncStorage on mount
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [
          storedEnvelope,
          storedMembers,
          storedPayments,
          storedSettings,
          storedReceiptSeq,
          storedMemberSeq,
          storedSyncQueue,
          storedLastSynced,
          storedGoogleOnboardingDone,
          storedGoogleUserRaw,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_DATABASE_V3),
          AsyncStorage.getItem(STORAGE_KEY_MEMBERS),
          AsyncStorage.getItem(STORAGE_KEY_PAYMENTS),
          AsyncStorage.getItem(STORAGE_KEY_SETTINGS),
          AsyncStorage.getItem(STORAGE_KEY_RECEIPT_SEQ),
          AsyncStorage.getItem(STORAGE_KEY_MEMBER_SEQ),
          loadPendingSyncQueue(),
          loadLastSyncedTimestamp(),
          AsyncStorage.getItem(STORAGE_KEY_GOOGLE_ONBOARDING_DONE),
          AsyncStorage.getItem(STORAGE_KEY_GOOGLE_USER),
        ]);

        let parsedGoogleUser: GoogleAuthUser | null = null;
        if (storedGoogleUserRaw) {
          try {
            const u = JSON.parse(storedGoogleUserRaw);
            if (u && typeof u.email === 'string' && u.email.trim()) {
              parsedGoogleUser = {
                email: u.email.trim(),
                name: typeof u.name === 'string' && u.name.trim() ? u.name.trim() : 'Royal Gym Owner',
                photoUrl: typeof u.photoUrl === 'string' ? u.photoUrl : undefined,
              };
            }
          } catch {
            parsedGoogleUser = null;
          }
        }

        let rawMembers = INITIAL_MEMBERS;
        let rawPayments = INITIAL_PAYMENTS;
        let rawSettings = INITIAL_SETTINGS;
        let rawReceiptSeq = 1001;
        let rawMemberSeq = 101;

        if (storedEnvelope) {
          try {
            const envelope: DatabaseEnvelope = JSON.parse(storedEnvelope);
            if (envelope && envelope.version === 3 && Array.isArray(envelope.members)) {
              rawMembers = envelope.members;
              rawPayments = Array.isArray(envelope.payments) ? envelope.payments : [];
              if (envelope.settings && envelope.settings.gymName) {
                rawSettings = { ...INITIAL_SETTINGS, ...envelope.settings };
              }
              if (typeof envelope.receiptSeq === 'number' && envelope.receiptSeq > 0) {
                rawReceiptSeq = envelope.receiptSeq;
              }
              if (typeof envelope.memberSeq === 'number' && envelope.memberSeq > 0) {
                rawMemberSeq = envelope.memberSeq;
              }
            }
          } catch (err) {
            console.warn('Failed to parse database envelope:', err);
          }
        } else {
          if (storedMembers) {
            const parsed = JSON.parse(storedMembers);
            if (Array.isArray(parsed)) rawMembers = parsed;
          }
          if (storedPayments) {
            const parsedP = JSON.parse(storedPayments);
            if (Array.isArray(parsedP)) rawPayments = parsedP;
          }
          if (storedSettings) {
            const parsed = JSON.parse(storedSettings);
            rawSettings = {
              ...INITIAL_SETTINGS,
              ...parsed,
              plans:
                parsed.plans && Array.isArray(parsed.plans) && parsed.plans.length > 0
                  ? parsed.plans
                  : DEFAULT_PLANS,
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

        const migrated = migrateToV3({
          members: rawMembers,
          payments: rawPayments,
          settings: rawSettings,
        });

        let maxExistingReceipt = 0;
        for (const p of migrated.payments) {
          const match = p.receiptNumber.match(/\d+$/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (!isNaN(num) && num > maxExistingReceipt) maxExistingReceipt = num;
          }
        }

        let maxExistingMember = 0;
        for (const m of migrated.members) {
          const match = m.id.match(/\d+$/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (!isNaN(num) && num > maxExistingMember) maxExistingMember = num;
          }
        }

        const safeReceiptSeq = Math.max(rawReceiptSeq, maxExistingReceipt + 1, 1001);
        const safeMemberSeq = Math.max(rawMemberSeq, maxExistingMember + 1, 101);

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
            return generateReceiptNumber(cur, 'RG');
          }
        );

        const finalPayments =
          newTransactions.length > 0
            ? [...newTransactions, ...migrated.payments]
            : migrated.payments;

        if (isMounted) {
          setMembers(updatedMembers);
          setPayments(finalPayments);
          setSettings(rawSettings);
          setSyncQueue(storedSyncQueue);
          setLastSyncedAt(storedLastSynced || rawSettings.lastSynced);
          setGoogleUser(parsedGoogleUser);
          setIsGoogleOnboardingDone(
            storedGoogleOnboardingDone === 'true' || Boolean(parsedGoogleUser)
          );
        }

        const initialEnvelope: DatabaseEnvelope = {
          version: 3,
          timestamp: new Date().toISOString(),
          settings: rawSettings,
          members: updatedMembers,
          payments: finalPayments,
          receiptSeq: receiptSeqRef.current,
          memberSeq: safeMemberSeq,
        };
        await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(initialEnvelope));
      } catch (err) {
        console.warn('AsyncStorage load failed:', err);
      } finally {
        if (isMounted) {
          setIsHydrated(true);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  // Synchronize unified atomic envelope whenever state updates
  useEffect(() => {
    if (!isHydrated) return;
    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings,
      members,
      payments,
      receiptSeq: receiptSeqRef.current,
      memberSeq: memberSeqRef.current,
    };
    AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_MEMBERS, JSON.stringify(members)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(payments)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_RECEIPT_SEQ, String(receiptSeqRef.current)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_MEMBER_SEQ, String(memberSeqRef.current)).catch(() => {});
  }, [members, payments, settings, isHydrated]);

  // Monitor network connectivity via @react-native-community/netinfo
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const reachable = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(reachable);
    });
    return () => unsubscribe();
  }, []);

  // Silent Background Auto-Sync Worker (Only runs when googleUser !== null)
  const runSyncWorker = useCallback(
    async (forceAll = false, overrideUser?: GoogleAuthUser | null): Promise<boolean> => {
      const activeUser = overrideUser !== undefined ? overrideUser : googleUser;
      const isAuthenticated = activeUser !== null;

      // Guard: Only execute Firestore sync if authenticated with Google
      if (!isAuthenticated) return false;
      if (syncInFlightRef.current || !isHydrated) return false;

      const pendingCount = getPendingSyncCount(syncQueue);
      if (!forceAll && (!isOnline || pendingCount === 0)) return false;

      syncInFlightRef.current = true;
      setIsSyncing(true);
      setLastSyncError(undefined);

      try {
        const result = await performBackgroundSync({
          queue: syncQueue,
          members,
          payments,
          settings,
          isAuthenticated: true,
          googleUser: activeUser,
          forceAll,
        });

        if (!result.success) {
          return false;
        }

        setSyncQueue(result.remainingQueue);
        setLastSyncedAt(result.syncedAt);

        // Update any member cloudPhotoUrl returned by Base64 encoding
        const uploadedIds = Object.keys(result.updatedAvatarUrls);
        if (uploadedIds.length > 0) {
          setMembers((prev) =>
            prev.map((m) =>
              result.updatedAvatarUrls[m.id]
                ? { ...m, cloudPhotoUrl: result.updatedAvatarUrls[m.id] }
                : m
            )
          );
        }

        setSettings((prev) => ({ ...prev, lastSynced: result.syncedAt }));
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud sync deferred (offline)';
        setLastSyncError(msg);
        return false;
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [googleUser, isHydrated, isOnline, syncQueue, members, payments, settings]
  );

  // Trigger silent background sync when authenticated, online, and queue has items
  useEffect(() => {
    if (!isHydrated || !isOnline || !googleUser) return;
    if (getPendingSyncCount(syncQueue) === 0) return;

    const timer = setTimeout(() => {
      runSyncWorker(false);
    }, 1500);

    return () => clearTimeout(timer);
  }, [isHydrated, isOnline, googleUser, syncQueue, runSyncWorker]);

  // Google Sign-In Method: saves user, marks 1-time onboarding done, turns Cloud Sync ON
  const loginWithGoogle = useCallback(
    async (user?: GoogleAuthUser): Promise<void> => {
      const authenticatedUser: GoogleAuthUser = user || {
        email: 'royalgym.bokaro@gmail.com',
        name: `${settings.gymName || 'Royal Gym'} Owner`,
      };

      setGoogleUser(authenticatedUser);
      setIsGoogleOnboardingDone(true);

      await Promise.all([
        AsyncStorage.setItem(STORAGE_KEY_GOOGLE_USER, JSON.stringify(authenticatedUser)),
        AsyncStorage.setItem(STORAGE_KEY_GOOGLE_ONBOARDING_DONE, 'true'),
      ]);

      // Trigger immediate background sync of all existing local records
      setTimeout(() => {
        runSyncWorker(true, authenticatedUser);
      }, 200);
    },
    [settings.gymName, runSyncWorker]
  );

  // Offline Skip Method: marks onboarding done (`googleUser: null`), keeps Cloud Sync OFF
  const skipGoogleLogin = useCallback(async (): Promise<void> => {
    setGoogleUser(null);
    setIsGoogleOnboardingDone(true);
    await AsyncStorage.setItem(STORAGE_KEY_GOOGLE_ONBOARDING_DONE, 'true');
  }, []);

  // Logout Method: clears Google user, turns off Cloud Sync, keeps 100% of local data intact
  const logoutGoogle = useCallback(async (): Promise<void> => {
    setGoogleUser(null);
    setLastSyncError(undefined);
    await AsyncStorage.removeItem(STORAGE_KEY_GOOGLE_USER);
    await signOutNativeGoogle();
  }, []);

  // Synchronized Members with Due Policy and Absent Month Status
  const computedMembers = useMemo(() => {
    return members.map((m) => {
      const computed = computeMemberDueStatus(m, settings);
      return {
        ...m,
        photoUri: m.photoUri || m.cloudPhotoUrl,
        dueAmount: computed.dueAmount,
        dueStatusText: computed.dueStatusText,
        status: computed.status,
      };
    });
  }, [members, settings]);

  // Derived Dynamic Financial & Member Stats
  const stats: FinancialStats = useMemo(() => {
    const activeMembers = computedMembers.filter((m) => !m.isArchived);
    const completedPayments = payments.filter((p) => !p.status || p.status === 'Completed');
    const totalCollected = completedPayments.reduce((acc, curr) => acc + curr.amount, 0);
    const totalPending = activeMembers.reduce((acc, curr) => acc + curr.dueAmount, 0);

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const thisMonthIsoPrefix = todayIso.slice(0, 7); // 'YYYY-MM'
    const activeCount = activeMembers.length;

    // Use computed status (consistent with absentMonthPolicy, advanceCredit & due policies)
    const paidCount = activeMembers.filter((m) => m.status === 'PAID').length;
    const pendingCount = activeMembers.filter((m) => m.status === 'PENDING' || m.status === 'PARTIAL').length;

    // Expired / Overdue: only active members whose nextDueDate is strictly past today and not cleared
    const expiredCount = activeMembers.filter(
      (m) => m.status !== 'PAID' && Boolean(m.nextDueDate && m.nextDueDate < todayIso)
    ).length;

    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();
    const prevMonth = thisMonth === 0 ? 11 : thisMonth - 1;
    const prevYear = thisMonth === 0 ? thisYear - 1 : thisYear;

    const thisMonthTotal = completedPayments
      .filter((p) => {
        const parsed = parsePaymentDate(p);
        if (parsed.confidence === 'unknown') return false;
        return parsed.date.getMonth() === thisMonth && parsed.date.getFullYear() === thisYear;
      })
      .reduce((acc, c) => acc + c.amount, 0);

    const prevMonthTotal = completedPayments
      .filter((p) => {
        const parsed = parsePaymentDate(p);
        if (parsed.confidence === 'unknown') return false;
        return parsed.date.getMonth() === prevMonth && parsed.date.getFullYear() === prevYear;
      })
      .reduce((acc, c) => acc + c.amount, 0);

    // Monthly Target = collected this month + dues falling in or prior to this month
    // (Prevents lifetime global debt from distorting monthly collection efficiency)
    const currentMonthPending = activeMembers
      .filter(
        (m) =>
          m.status !== 'PAID' &&
          m.dueAmount > 0 &&
          (!m.nextDueDate || m.nextDueDate.slice(0, 7) <= thisMonthIsoPrefix)
      )
      .reduce((acc, curr) => acc + curr.dueAmount, 0);

    const monthlyTarget = thisMonthTotal + currentMonthPending;
    const settlementRatio =
      monthlyTarget > 0 ? Math.round((thisMonthTotal / monthlyTarget) * 100) : 100;

    const collectionGrowthPct =
      prevMonthTotal > 0
        ? Math.round(((thisMonthTotal - prevMonthTotal) / prevMonthTotal) * 100)
        : thisMonthTotal > 0
        ? 100
        : 0;

    const outstandingRatePct =
      monthlyTarget > 0 ? Number(((totalPending / monthlyTarget) * 100).toFixed(1)) : 0;

    return {
      totalCollected,
      thisMonthCollected: thisMonthTotal,
      totalPending,
      settlementRatio,
      activeCount,
      paidCount,
      pendingCount,
      expiredCount,
      collectionGrowthPct,
      outstandingRatePct,
    };
  }, [computedMembers, payments]);

  const syncState: SyncStatusState = useMemo(
    () => ({
      isAuthenticated: googleUser !== null,
      user: googleUser,
      isOnline,
      isSyncing,
      pendingCount: getPendingSyncCount(syncQueue),
      lastSyncedAt,
      lastError: lastSyncError,
    }),
    [googleUser, isOnline, isSyncing, syncQueue, lastSyncedAt, lastSyncError]
  );

  // Quick Mark Member Paid (< 100ms optimistic execution)
  const markMemberPaid = (memberId: string, mode: PaymentMode = 'UPI'): PaymentReceipt | null => {
    const member = computedMembers.find((m) => m.id === memberId);
    if (!member || member.dueAmount <= 0) return null;

    const amountPaid = member.dueAmount;
    const receiptNumber = reserveReceiptNumber();

    const now = new Date();
    const todayStr = toLocalISODate(now);
    const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
    const periodLabel = now.toLocaleString('en-US', { month: 'short', year: 'numeric' });
    const preferredDay = parseFlexibleDate(member.joinedDate).getDate();
    const baseDateStr = member.nextDueDate || todayStr;
    let nextDueDate = calculateNextDueDate(
      baseDateStr,
      member.planDurationMonths || 1,
      settings.dueDatePolicy,
      preferredDay
    );
    if (parseFlexibleDate(nextDueDate).getTime() <= now.getTime()) {
      nextDueDate = calculateNextDueDate(
        todayStr,
        member.planDurationMonths || 1,
        settings.dueDatePolicy,
        preferredDay
      );
    }

    const historyItem: MemberHistoryItem = {
      id: `H-${Date.now()}`,
      monthYear: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      date: fullDateStr,
      status: 'Cleared',
      details: `${formatDate(now)} • Full Clearance • ${mode}`,
      amount: amountPaid,
      totalFee: amountPaid,
      remainingBalance: 0,
      mode,
      planName: member.plan,
      receiptNumber,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          return {
            ...m,
            dueAmount: 0,
            status: 'PAID',
            dueStatusText: (m.advanceCredit || 0) > 0 ? `Advance: ₹${m.advanceCredit}` : 'Fees Cleared',
            totalPaid: m.totalPaid + amountPaid,
            nextDueDate,
            billingStartDate: todayStr,
            updatedAt: now.toISOString(),
            history: [historyItem, ...m.history],
          };
        }
        return m;
      })
    );

    const newTxn: PaymentTransaction = {
      id: `TXN-${Date.now()}`,
      receiptNumber,
      memberId: member.id,
      memberName: member.fullName,
      memberPhone: member.phone,
      memberInitials: member.initials,
      amount: amountPaid,
      totalFee: amountPaid,
      mode,
      planName: member.plan,
      periodLabel,
      dateGroup: 'TODAY',
      dateStr: fullDateStr,
      time: formatTime(now),
      status: 'Completed',
      remainingBalance: 0,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
    };

    setPayments((prev) => [newTxn, ...prev]);
    enqueueSyncItems({ memberIds: [member.id], paymentIds: [newTxn.id] });

    return {
      receiptNumber,
      date: fullDateStr,
      time: formatTime(now),
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount: amountPaid,
      totalFee: amountPaid,
      mode,
      plan: member.plan,
      periodLabel,
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location || 'Main Road, Bokaro',
      remainingDue: 0,
    };
  };

  // Record Custom Partial or Full Payment (< 100ms optimistic execution)
  const recordCustomPayment = (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ): PaymentReceipt | null => {
    const member = computedMembers.find((m) => m.id === memberId);
    if (!member || amount <= 0) return null;

    const receiptNumber = reserveReceiptNumber();

    const now = new Date();
    const todayStr = toLocalISODate(now);
    const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
    const periodLabel = now.toLocaleString('en-US', { month: 'short', year: 'numeric' });
    const baseTotalFee = member.dueAmount > 0 ? member.dueAmount : member.planFee || amount;
    let remainingDue = 0;
    let newAdvance = member.advanceCredit || 0;

    if (amount > member.dueAmount) {
      const excess = amount - member.dueAmount;
      newAdvance += excess;
      remainingDue = 0;
    } else {
      remainingDue = member.dueAmount - amount;
    }

    const newStatus = remainingDue === 0 ? ('PAID' as const) : ('PARTIAL' as const);

    let nextDueDate = member.nextDueDate;
    if (remainingDue === 0) {
      const preferredDay = parseFlexibleDate(member.joinedDate).getDate();
      const baseDateStr = member.nextDueDate || todayStr;
      nextDueDate = calculateNextDueDate(
        baseDateStr,
        member.planDurationMonths || 1,
        settings.dueDatePolicy,
        preferredDay
      );
      if (parseFlexibleDate(nextDueDate).getTime() <= now.getTime()) {
        nextDueDate = calculateNextDueDate(
          todayStr,
          member.planDurationMonths || 1,
          settings.dueDatePolicy,
          preferredDay
        );
      }
    }

    const historyItem: MemberHistoryItem = {
      id: `H-${Date.now()}`,
      monthYear: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      date: fullDateStr,
      status: remainingDue === 0 ? 'Cleared' : 'Partial',
      details:
        note ||
        (amount > member.dueAmount
          ? `${formatDate(now)} • ${mode} • Cleared ₹${member.dueAmount} + ₹${amount - member.dueAmount} Advance`
          : `${formatDate(now)} • ${mode}${remainingDue > 0 ? ` • Due ₹${remainingDue}` : ''}`),
      amount,
      totalFee: baseTotalFee,
      remainingBalance: remainingDue,
      mode,
      planName: member.plan,
      receiptNumber,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          return {
            ...m,
            dueAmount: remainingDue,
            advanceCredit: newAdvance > 0 ? newAdvance : undefined,
            status: newStatus,
            dueStatusText:
              remainingDue === 0
                ? newAdvance > 0
                  ? `Advance: ₹${newAdvance}`
                  : 'Fees Cleared'
                : `₹${remainingDue} remaining`,
            totalPaid: m.totalPaid + amount,
            nextDueDate: remainingDue === 0 ? nextDueDate : m.nextDueDate,
            billingStartDate: remainingDue === 0 ? todayStr : m.billingStartDate,
            updatedAt: now.toISOString(),
            history: [historyItem, ...m.history],
          };
        }
        return m;
      })
    );

    const newTxn: PaymentTransaction = {
      id: `TXN-${Date.now()}`,
      receiptNumber,
      memberId: member.id,
      memberName: member.fullName,
      memberPhone: member.phone,
      memberInitials: member.initials,
      amount,
      totalFee: baseTotalFee,
      mode,
      planName: member.plan,
      periodLabel,
      dateGroup: 'TODAY',
      dateStr: fullDateStr,
      time: formatTime(now),
      status: 'Completed',
      remainingBalance: remainingDue,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
    };

    setPayments((prev) => [newTxn, ...prev]);
    enqueueSyncItems({ memberIds: [member.id], paymentIds: [newTxn.id] });

    return {
      receiptNumber,
      date: fullDateStr,
      time: formatTime(now),
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount,
      totalFee: baseTotalFee,
      mode,
      plan: member.plan,
      periodLabel,
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location || 'Main Road, Bokaro',
      remainingDue,
    };
  };

  // Add Member with Atomic Monotonic IDs & Immediate Receipt Generation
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
    discount?: number
  ): { member: Member; receipt: PaymentReceipt | null } => {
    const finalDiscount = Math.max(0, discount || 0);
    const totalRequired = Math.max(0, planFee + admissionFee - finalDiscount);
    let dueAmount = 0;
    let advanceCredit = 0;

    if (initialPaid > totalRequired) {
      advanceCredit = initialPaid - totalRequired;
      dueAmount = 0;
    } else {
      dueAmount = totalRequired - initialPaid;
    }

    const id = reserveMemberId();
    const initials =
      name
        .split(' ')
        .filter(Boolean)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'M';

    const parsedJoinDate = joiningDate ? parseFlexibleDate(joiningDate) : new Date();
    const finalJoinDate = joiningDate || `${formatDate(parsedJoinDate)} ${parsedJoinDate.getFullYear()}`;
    const billingStartIso = toLocalISODate(parsedJoinDate);
    const periodLabel = parsedJoinDate.toLocaleString('en-US', { month: 'short', year: 'numeric' });

    const durationMonths = resolvePlanDurationMonths(plan, settings);

    const nextDueDate = calculateNextDueDate(
      billingStartIso,
      durationMonths,
      settings.dueDatePolicy,
      parsedJoinDate.getDate()
    );

    const receiptNumber = reserveReceiptNumber();
    const now = new Date();

    const initialHistoryItem: MemberHistoryItem = {
      id: `H-${Date.now()}`,
      monthYear: parsedJoinDate.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      date: finalJoinDate,
      status: dueAmount === 0 ? 'Cleared' : initialPaid > 0 ? 'Partial' : 'Pending',
      details:
        initialPaid > 0
          ? `Admission Payment: ₹${initialPaid} • ${mode}${
              finalDiscount > 0 ? ` (Discount: ₹${finalDiscount})` : ''
            }`
          : `Pay Later Admission • Due ₹${dueAmount}`,
      amount: initialPaid,
      totalFee: totalRequired,
      remainingBalance: dueAmount,
      mode,
      planName: plan,
      receiptNumber,
    };

    const newMember: Member = {
      id,
      fullName: name,
      phone,
      initials,
      status: dueAmount === 0 ? 'PAID' : 'PENDING',
      dueAmount,
      dueStatusText:
        dueAmount === 0
          ? advanceCredit > 0
            ? `Advance: ₹${advanceCredit}`
            : 'Fees Cleared'
          : `Due ₹${dueAmount}`,
      plan,
      planFee,
      totalPaid: initialPaid,
      joinedDate: finalJoinDate,
      billingStartDate: billingStartIso,
      nextDueDate,
      planDurationMonths: durationMonths,
      isAbsent: false,
      waivedPeriods: [],
      admissionFee,
      admissionStatus: admissionFee === 0 ? 'Waived' : initialPaid >= admissionFee ? 'Paid' : 'Pending',
      photoUri,
      discount: finalDiscount > 0 ? finalDiscount : undefined,
      advanceCredit: advanceCredit > 0 ? advanceCredit : undefined,
      updatedAt: now.toISOString(),
      history: [initialHistoryItem],
    };

    setMembers((prev) => [newMember, ...prev]);

    let createdTxnId: string | undefined;
    if (initialPaid > 0) {
      const newTxn: PaymentTransaction = {
        id: `TXN-${Date.now()}`,
        receiptNumber,
        memberId: id,
        memberName: name,
        memberPhone: phone,
        memberInitials: initials,
        amount: initialPaid,
        totalFee: totalRequired,
        mode,
        subMode: mode === 'UPI' ? 'UPI / Online' : 'Cash Desk',
        planName: plan,
        periodLabel,
        dateGroup: 'TODAY',
        dateStr: finalJoinDate,
        time: formatTime(now),
        status: 'Completed',
        remainingBalance: dueAmount,
        createdAt: now.toISOString(),
        dateConfidence: 'exact',
      };
      createdTxnId = newTxn.id;
      setPayments((prev) => [newTxn, ...prev]);
    }

    enqueueSyncItems({
      memberIds: [id],
      paymentIds: createdTxnId ? [createdTxnId] : [],
    });

    const receipt: PaymentReceipt = {
      receiptNumber,
      date: finalJoinDate,
      time: formatTime(now),
      memberName: name,
      phone,
      memberId: id,
      amount: initialPaid,
      totalFee: totalRequired,
      mode,
      plan,
      periodLabel,
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location || 'Main Road, Bokaro',
      remainingDue: dueAmount,
    };

    return { member: newMember, receipt };
  };

  // Update Member Avatar Photo Optimistically (< 100ms) + Queue Cloud Upload
  const updateMemberPhoto = (memberId: string, photoUri?: string) => {
    const nowIso = new Date().toISOString();
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              photoUri,
              cloudPhotoUrl: photoUri ? undefined : undefined,
              updatedAt: nowIso,
            }
          : m
      )
    );
    enqueueSyncItems({ memberIds: [memberId] });
  };

  // Delete Member with Archival or Purge option
  const deleteMember = (memberId: string, purgePayments = false): boolean => {
    const idx = members.findIndex((m) => m.id === memberId);
    if (idx === -1) return false;
    const target = members[idx];

    const backupPayments = purgePayments
      ? payments.filter((p) => p.memberId === memberId)
      : [];
    setDeletedBackup({ member: target, index: idx, purgedPayments: backupPayments });

    if (purgePayments) {
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      setPayments((prev) => prev.filter((p) => p.memberId !== memberId));
      enqueueSyncItems({
        deletedMemberIds: [memberId],
        deletedPaymentIds: backupPayments.map((p) => p.id),
      });
    } else {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? {
                ...m,
                isArchived: true,
                status: 'PAID',
                dueAmount: 0,
                dueStatusText: 'Archived Member',
                updatedAt: new Date().toISOString(),
              }
            : m
        )
      );
      enqueueSyncItems({ memberIds: [memberId] });
    }

    setTimeout(() => {
      setDeletedBackup((curr) => (curr?.member.id === memberId ? null : curr));
    }, 6000);

    return true;
  };

  const undoDeleteMember = (): boolean => {
    if (!deletedBackup) return false;
    setMembers((prev) => {
      const copy = [...prev];
      if (deletedBackup.purgedPayments.length > 0) {
        copy.splice(deletedBackup.index, 0, deletedBackup.member);
      } else {
        const idx = copy.findIndex((m) => m.id === deletedBackup.member.id);
        if (idx !== -1) {
          copy[idx] = { ...deletedBackup.member, isArchived: false };
        } else {
          copy.splice(deletedBackup.index, 0, { ...deletedBackup.member, isArchived: false });
        }
      }
      return copy;
    });

    if (deletedBackup.purgedPayments.length > 0) {
      setPayments((prev) => [...deletedBackup.purgedPayments, ...prev]);
      enqueueSyncItems({
        memberIds: [deletedBackup.member.id],
        paymentIds: deletedBackup.purgedPayments.map((p) => p.id),
        unDeleteMemberIds: [deletedBackup.member.id],
        unDeletePaymentIds: deletedBackup.purgedPayments.map((p) => p.id),
      });
    } else {
      enqueueSyncItems({ memberIds: [deletedBackup.member.id] });
    }

    setDeletedBackup(null);
    return true;
  };

  // Waive Member Fee under Absent Month Policy
  const waiveMemberFee = (memberId: string, reason = 'Absent Month Policy Waiver'): boolean => {
    const member = computedMembers.find((m) => m.id === memberId);
    if (!member || member.dueAmount <= 0) return false;

    const now = new Date();
    const currentPeriod = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    if (member.waivedPeriods && member.waivedPeriods.includes(currentPeriod)) {
      return false;
    }

    const waivedAmount = member.dueAmount;
    const historyItem: MemberHistoryItem = {
      id: `H-${Date.now()}`,
      monthYear: currentPeriod,
      date: `${formatDate(now)} ${now.getFullYear()}`,
      status: 'Waived',
      details: `${formatDate(now)} • ${reason} • Waived ₹${waivedAmount} (${currentPeriod})`,
      amount: 0,
      totalFee: waivedAmount,
      remainingBalance: 0,
      planName: member.plan,
    };

    const todayStr = toLocalISODate(now);
    const preferredDay = parseFlexibleDate(member.joinedDate).getDate();
    const nextDueDate = calculateNextDueDate(
      todayStr,
      member.planDurationMonths || 1,
      settings.dueDatePolicy,
      preferredDay
    );

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          const updatedPeriods = [...(m.waivedPeriods || []), currentPeriod];
          return {
            ...m,
            dueAmount: 0,
            status: 'PAID',
            isAbsent: true,
            absentFrom: m.absentFrom || todayStr,
            waivedPeriods: updatedPeriods,
            nextDueDate,
            dueStatusText: 'Fees Cleared (Waived)',
            updatedAt: now.toISOString(),
            history: [historyItem, ...m.history],
          };
        }
        return m;
      })
    );
    enqueueSyncItems({ memberIds: [memberId] });
    return true;
  };

  // Toggle Member Absent Flag for Automatic Fee Pause & Resume
  const toggleMemberAbsent = (memberId: string): boolean => {
    const now = new Date();
    const todayStr = toLocalISODate(now);
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          const nextAbsent = !m.isAbsent;
          if (nextAbsent) {
            const currentComputedDue = computeMemberDueStatus(m, settings).dueAmount;
            return {
              ...m,
              isAbsent: true,
              pausedDueAmount: currentComputedDue,
              dueAmount: 0,
              absentFrom: todayStr,
              absentUntil: undefined,
              status: 'PAID',
              dueStatusText: 'Absent (Fees Paused)',
              updatedAt: now.toISOString(),
            };
          } else {
            const restoredDue = m.pausedDueAmount !== undefined ? m.pausedDueAmount : m.dueAmount;
            const preferredDay = parseFlexibleDate(m.joinedDate).getDate();
            const newNextDueDate = calculateNextDueDate(
              todayStr,
              m.planDurationMonths || 1,
              settings.dueDatePolicy,
              preferredDay
            );
            return {
              ...m,
              isAbsent: false,
              pausedDueAmount: undefined,
              dueAmount: restoredDue,
              status: restoredDue === 0 ? 'PAID' : 'PENDING',
              absentUntil: todayStr,
              billingStartDate: todayStr,
              nextDueDate: newNextDueDate,
              dueStatusText: restoredDue === 0 ? 'Fees Cleared' : `Due ₹${restoredDue}`,
              updatedAt: now.toISOString(),
            };
          }
        }
        return m;
      })
    );
    enqueueSyncItems({ memberIds: [memberId] });
    return true;
  };

  // Real Database Backup & Restore
  const exportBackup = async (): Promise<GymBackupData> => {
    const now = new Date().toISOString();
    const safeSettings = { ...settings };
    const backup: GymBackupData = {
      app: 'RoyalGym',
      version: '3.0',
      exportedAt: now,
      settings: safeSettings,
      members,
      payments,
      receiptSeq: receiptSeqRef.current,
      memberSeq: memberSeqRef.current,
    };

    return backup;
  };

  const restoreBackup = async (data: GymBackupData): Promise<boolean> => {
    if (!data || data.app !== 'RoyalGym' || !Array.isArray(data.members) || !Array.isArray(data.payments)) {
      throw new Error('Invalid Royal Gym backup file: root structure is missing or malformed.');
    }

    const memberIdSet = new Set<string>();
    const txnIdSet = new Set<string>();
    const receiptNumSet = new Set<string>();

    const normalizedMembers: Member[] = [];
    for (const m of data.members) {
      if (!m || typeof m !== 'object') throw new Error('Backup contains an invalid member entry.');
      if (typeof m.id !== 'string' || !m.id.trim()) throw new Error('Member record missing valid ID.');
      if (memberIdSet.has(m.id)) throw new Error(`Duplicate member ID found in backup: ${m.id}`);
      memberIdSet.add(m.id);

      if (typeof m.fullName !== 'string' || !m.fullName.trim()) {
        throw new Error(`Member ${m.id} has invalid full name.`);
      }

      normalizedMembers.push({
        ...m,
        phone: typeof m.phone === 'string' ? m.phone.trim() : '',
        initials: m.initials || m.fullName.slice(0, 2).toUpperCase(),
        plan: m.plan || '1 Month Plan',
        planFee: typeof m.planFee === 'number' && m.planFee >= 0 ? m.planFee : 500,
        admissionFee: typeof m.admissionFee === 'number' && m.admissionFee >= 0 ? m.admissionFee : 800,
        admissionStatus: m.admissionStatus || 'Paid',
        status: m.dueAmount === 0 ? 'PAID' : 'PENDING',
        dueStatusText: m.dueStatusText || (m.dueAmount === 0 ? 'Fees Cleared' : `Due ₹${m.dueAmount}`),
        history: Array.isArray(m.history) ? m.history : [],
        isArchived: Boolean(m.isArchived),
        isAbsent: Boolean(m.isAbsent),
        waivedPeriods: Array.isArray(m.waivedPeriods) ? m.waivedPeriods : [],
      });
    }

    const normalizedPayments: PaymentTransaction[] = [];
    for (const p of data.payments) {
      if (!p || typeof p !== 'object') throw new Error('Backup contains an invalid payment transaction.');
      if (typeof p.id !== 'string' || !p.id.trim()) throw new Error('Payment transaction missing valid ID.');
      if (txnIdSet.has(p.id)) throw new Error(`Duplicate transaction ID found in backup: ${p.id}`);
      txnIdSet.add(p.id);

      if (typeof p.receiptNumber !== 'string' || !p.receiptNumber.trim()) {
        throw new Error(`Transaction ${p.id} missing valid receipt number.`);
      }
      if (receiptNumSet.has(p.receiptNumber)) {
        throw new Error(`Duplicate receipt number in backup: ${p.receiptNumber}`);
      }
      receiptNumSet.add(p.receiptNumber);

      if (!memberIdSet.has(p.memberId)) {
        throw new Error(`Payment ${p.receiptNumber} references non-existent member ID: ${p.memberId}`);
      }

      normalizedPayments.push({
        ...p,
        memberName: p.memberName || 'Member',
        memberPhone: p.memberPhone || '',
        memberInitials: p.memberInitials || 'M',
        dateGroup: p.dateGroup || 'EARLIER',
        dateStr: p.dateStr || 'Recent',
        time: p.time || '12:00 PM',
        status: p.status || 'Completed',
        remainingBalance:
          typeof p.remainingBalance === 'number' && p.remainingBalance >= 0 ? p.remainingBalance : 0,
      });
    }

    let maxImportedReceipt = data.receiptSeq || 0;
    for (const p of normalizedPayments) {
      const match = p.receiptNumber.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (!isNaN(num) && num > maxImportedReceipt) maxImportedReceipt = num;
      }
    }
    const safeReceiptSeq = Math.max(receiptSeqRef.current, maxImportedReceipt + 1, 1001);

    let maxImportedMember = data.memberSeq || 0;
    for (const m of normalizedMembers) {
      const match = m.id.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (!isNaN(num) && num > maxImportedMember) maxImportedMember = num;
      }
    }
    const safeMemberSeq = Math.max(memberSeqRef.current, maxImportedMember + 1, 101);

    let mergedSettings: GymSettings | undefined;
    if (data.settings && typeof data.settings === 'object' && data.settings.gymName) {
      mergedSettings = {
        ...settings,
        ...data.settings,
        // Preserve active device security settings & real cloud sync timestamp
        isPasscodeEnabled: settings.isPasscodeEnabled,
        lastSynced: settings.lastSynced,
      };
    }

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: mergedSettings || settings,
      members: normalizedMembers,
      payments: normalizedPayments,
      receiptSeq: safeReceiptSeq,
      memberSeq: safeMemberSeq,
    };

    await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope));

    receiptSeqRef.current = safeReceiptSeq;
    setReceiptSeq(safeReceiptSeq);
    memberSeqRef.current = safeMemberSeq;
    setMemberSeq(safeMemberSeq);

    setMembers(normalizedMembers);
    setPayments(normalizedPayments);
    if (mergedSettings) {
      setSettings(mergedSettings);
    }

    enqueueSyncItems({
      memberIds: normalizedMembers.map((m) => m.id),
      paymentIds: normalizedPayments.map((p) => p.id),
      settingsDirty: true,
    });

    return true;
  };

  const updateSettings = (newSettings: Partial<GymSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      if (newSettings.location && !newSettings.gymAddress) {
        updated.gymAddress = newSettings.location;
      }
      if (newSettings.gymAddress && !newSettings.location) {
        updated.location = newSettings.gymAddress;
      }
      if (newSettings.plans && newSettings.plans.length > 0) {
        const p1 = newSettings.plans.find((p) => p.durationMonths === 1) || newSettings.plans[0];
        const p2 = newSettings.plans.find((p) => p.durationMonths === 3) || newSettings.plans[1];
        if (p1) updated.monthlyFee = p1.fee;
        if (p2) updated.quarterlyFee = p2.fee;
      }
      return updated;
    });
    enqueueSyncItems({ settingsDirty: true });
  };

  const resetToSampleData = () => {
    setMembers(INITIAL_MEMBERS);
    setPayments(INITIAL_PAYMENTS);
    setSettings(INITIAL_SETTINGS);
    const nextSafeReceiptSeq = Math.max(receiptSeqRef.current, 1001);
    const nextSafeMemberSeq = Math.max(memberSeqRef.current, 101);
    setReceiptSeq(nextSafeReceiptSeq);
    setMemberSeq(nextSafeMemberSeq);
    receiptSeqRef.current = nextSafeReceiptSeq;
    memberSeqRef.current = nextSafeMemberSeq;

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: INITIAL_SETTINGS,
      members: INITIAL_MEMBERS,
      payments: INITIAL_PAYMENTS,
      receiptSeq: nextSafeReceiptSeq,
      memberSeq: nextSafeMemberSeq,
    };
    AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_MEMBERS, JSON.stringify(INITIAL_MEMBERS)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(INITIAL_PAYMENTS)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(INITIAL_SETTINGS)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_RECEIPT_SEQ, String(nextSafeReceiptSeq)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_MEMBER_SEQ, String(nextSafeMemberSeq)).catch(() => {});
  };

  const triggerManualSync = async (): Promise<boolean> => {
    return await runSyncWorker(true);
  };

  const restoreFromCloud = async (): Promise<{ membersCount: number; paymentsCount: number } | null> => {
    if (!googleUser) return null;
    const cloudData = await pullCloudBackupFromFirestore();
    if (!cloudData || (cloudData.members.length === 0 && cloudData.payments.length === 0)) {
      return null;
    }

    const mergedSettings = cloudData.settings
      ? {
          ...settings,
          ...cloudData.settings,
          // Preserve active device security settings & real cloud sync timestamp
          isPasscodeEnabled: settings.isPasscodeEnabled,
          lastSynced: new Date().toISOString(),
        }
      : settings;

    const migrated = migrateToV3({
      members: cloudData.members,
      payments: cloudData.payments,
      settings: mergedSettings,
    });

    let maxImportedReceipt = 0;
    for (const p of migrated.payments) {
      const match = p.receiptNumber.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (!isNaN(num) && num > maxImportedReceipt) maxImportedReceipt = num;
      }
    }
    const safeReceiptSeq = Math.max(receiptSeqRef.current, maxImportedReceipt + 1, 1001);

    let maxImportedMember = 0;
    for (const m of migrated.members) {
      const match = m.id.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (!isNaN(num) && num > maxImportedMember) maxImportedMember = num;
      }
    }
    const safeMemberSeq = Math.max(memberSeqRef.current, maxImportedMember + 1, 101);

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: mergedSettings,
      members: migrated.members,
      payments: migrated.payments,
      receiptSeq: safeReceiptSeq,
      memberSeq: safeMemberSeq,
    };

    await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope));
    await AsyncStorage.setItem(STORAGE_KEY_RECEIPT_SEQ, String(safeReceiptSeq));
    await AsyncStorage.setItem(STORAGE_KEY_MEMBER_SEQ, String(safeMemberSeq));

    receiptSeqRef.current = safeReceiptSeq;
    setReceiptSeq(safeReceiptSeq);
    memberSeqRef.current = safeMemberSeq;
    setMemberSeq(safeMemberSeq);

    setMembers(migrated.members);
    setPayments(migrated.payments);
    if (cloudData.settings) {
      setSettings(mergedSettings);
    }
    return {
      membersCount: migrated.members.length,
      paymentsCount: migrated.payments.length,
    };
  };

  return (
    <GymContext.Provider
      value={{
        members: computedMembers,
        payments,
        settings,
        stats,
        syncState,
        googleUser,
        isGoogleOnboardingDone,
        isHydrated,
        loginWithGoogle,
        skipGoogleLogin,
        logoutGoogle,
        markMemberPaid,
        recordCustomPayment,
        addMember,
        updateMemberPhoto,
        deleteMember,
        undoDeleteMember,
        hasDeletedMemberToUndo: Boolean(deletedBackup),
        waiveMemberFee,
        toggleMemberAbsent,
        exportBackup,
        restoreBackup,
        updateSettings,
        resetToSampleData,
        triggerManualSync,
        restoreFromCloud,
      }}
    >
      {children}
    </GymContext.Provider>
  );
};

export const useGym = () => {
  const context = useContext(GymContext);
  if (!context) {
    throw new Error('useGym must be used within a GymProvider');
  }
  return context;
};