import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  rewindDueDate,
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
} from '../utils/avatarStorage';

export {
  computeMemberDueStatus,
  parsePaymentDate,
  processRecurringBilling,
  calculateCustomPaymentDues,
};
export type { BillingAccrualResult };

const STORAGE_KEY_DATABASE_V3 = '@royal_gym_database_v3';
const STORAGE_KEY_MEMBERS = '@royal_gym_members_v2';
const STORAGE_KEY_PAYMENTS = '@royal_gym_payments_v2';
const STORAGE_KEY_SETTINGS = '@royal_gym_settings_v2';
const STORAGE_KEY_RECEIPT_SEQ = '@royal_gym_receipt_seq_v2';
const STORAGE_KEY_MEMBER_SEQ = '@royal_gym_member_seq_v2';
const STORAGE_KEY_SETUP_ONBOARDING_DONE = '@royal_gym_setup_onboarding_done';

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
    discount?: number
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
  undoDeleteMember: () => boolean;
  hasDeletedMemberToUndo: boolean;
  waiveMemberFee: (memberId: string, reason?: string) => boolean;
  toggleMemberAbsent: (memberId: string) => boolean;
  exportBackup: () => Promise<GymBackupData>;
  restoreBackup: (backup: GymBackupData) => Promise<boolean>;
  updateSettings: (newSettings: Partial<GymSettings>) => void;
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

  const receiptSeqRef = useRef(1001);
  const memberSeqRef = useRef(101);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    receiptSeqRef.current = receiptSeq;
  }, [receiptSeq]);

  useEffect(() => {
    memberSeqRef.current = memberSeq;
  }, [memberSeq]);

  const enqueueEnvelopeWrite = (envelope: DatabaseEnvelope): Promise<void> => {
    const serialized = JSON.stringify(envelope);
    const writeOp = writeChainRef.current
      .catch(() => {}) // Prevent previous transient rejection from permanently breaking the queue
      .then(async () => {
        try {
          await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, serialized);
        } catch {
          // Retry once on transient storage failure
          await new Promise((resolve) => setTimeout(resolve, 100));
          await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, serialized);
        }
      });

    writeChainRef.current = writeOp.catch((err) => {
      console.warn('DatabaseEnvelope write failed after retry:', err);
    });

    return writeOp;
  };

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

  // Load from local AsyncStorage on initial launch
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
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_DATABASE_V3),
          AsyncStorage.getItem(STORAGE_KEY_MEMBERS),
          AsyncStorage.getItem(STORAGE_KEY_PAYMENTS),
          AsyncStorage.getItem(STORAGE_KEY_SETTINGS),
          AsyncStorage.getItem(STORAGE_KEY_RECEIPT_SEQ),
          AsyncStorage.getItem(STORAGE_KEY_MEMBER_SEQ),
        ]);

        let rawMembers = INITIAL_MEMBERS;
        let rawPayments = INITIAL_PAYMENTS;
        let rawSettings = INITIAL_SETTINGS;
        let rawReceiptSeq = 1001;
        let rawMemberSeq = 101;
        let loadedFromEnvelope = false;

        if (storedEnvelope) {
          try {
            const envelope: DatabaseEnvelope = JSON.parse(storedEnvelope);
            if (envelope && envelope.version === 3 && Array.isArray(envelope.members)) {
              loadedFromEnvelope = true;
              rawMembers = envelope.members;
              rawPayments = Array.isArray(envelope.payments) ? envelope.payments : [];
              if (envelope.settings && typeof envelope.settings === 'object') {
                rawSettings = {
                  ...INITIAL_SETTINGS,
                  ...envelope.settings,
                  plans:
                    Array.isArray(envelope.settings.plans) && envelope.settings.plans.length > 0
                      ? envelope.settings.plans
                      : DEFAULT_PLANS,
                };
              }
              if (typeof envelope.receiptSeq === 'number' && envelope.receiptSeq > 0) {
                rawReceiptSeq = envelope.receiptSeq;
              }
              if (typeof envelope.memberSeq === 'number' && envelope.memberSeq > 0) {
                rawMemberSeq = envelope.memberSeq;
              }
            }
          } catch (err) {
            console.warn('Failed to parse database envelope, falling back to v2 keys:', err);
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

        const hasBillingRollover =
          updatedMembers !== migrated.members || newTransactions.length > 0;

        if (isMounted) {
          setMembers(updatedMembers);
          setPayments(finalPayments);
          setSettings(rawSettings);
        }

        // Persist immediately on first launch or after rollover mutations via writeChainRef
        if (!loadedFromEnvelope || hasBillingRollover) {
          const initialEnvelope: DatabaseEnvelope = {
            version: 3,
            timestamp: new Date().toISOString(),
            settings: rawSettings,
            members: updatedMembers,
            payments: finalPayments,
            receiptSeq: receiptSeqRef.current,
            memberSeq: safeMemberSeq,
          };
          await enqueueEnvelopeWrite(initialEnvelope);
        }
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

  // Chained sequential writes to AsyncStorage whenever local state changes
  const isFirstSyncRef = useRef(true);
  useEffect(() => {
    if (!isHydrated) return;
    if (isFirstSyncRef.current) {
      isFirstSyncRef.current = false;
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
    enqueueEnvelopeWrite(envelope).catch((err) => {
      console.warn('Auto-sync envelope write failed:', err);
    });
  }, [members, payments, settings, receiptSeq, memberSeq, isHydrated]);

  // Dynamically computed members with current due status
  const computedMembers = useMemo(() => {
    return members.map((m) => {
      const computed = computeMemberDueStatus(m, settings);
      return {
        ...m,
        status: computed.status,
        dueAmount: computed.dueAmount,
        dueStatusText: computed.dueStatusText,
      };
    });
  }, [members, settings]);

  // Dynamically computed gym financial stats
  const stats = useMemo(() => {
    return calculateFinancialStats(computedMembers, payments);
  }, [computedMembers, payments]);

  // Debounced notification reminder sync
  useEffect(() => {
    if (!isHydrated) return;
    const timer = setTimeout(() => {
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
      let baseAnchor = targetMember.nextDueDate || todayIso;
      if (storedDue > 0 && netPlanCharge > 0) {
        const cyclesAlreadyInDue = Math.floor(storedDue / netPlanCharge);
        if (cyclesAlreadyInDue > 1) {
          let synced = baseAnchor;
          for (let i = 0; i < cyclesAlreadyInDue - 1; i++) {
            synced = calculateNextDueDate(
              synced,
              durationMonths,
              settings.dueDatePolicy,
              preferredDay
            );
          }
          baseAnchor = synced;
        }
      }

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
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const newTotalPaid = Number(m.totalPaid || 0) + paymentAmount;
        const isAdmissionPaid: 'Waived' | 'Pending' | 'Paid' =
          m.admissionStatus === 'Waived'
            ? 'Waived'
            : (m.admissionFee || 0) === 0 || newTotalPaid >= (m.admissionFee || 0)
            ? 'Paid'
            : 'Pending';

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
          history: [historyItem, ...(m.history || [])],
        };
      })
    );

    if (paymentAmount > 0) {
      setPayments((prev) => [newPayment, ...prev]);
    }

    const cycleStart = parseFlexibleDate(targetMember.billingStartDate || targetMember.joinedDate);
    const cycleEnd = parseFlexibleDate(nextDueStr);
    const validityPeriod =
      !isNaN(cycleStart.getTime()) && !isNaN(cycleEnd.getTime())
        ? `${formatFullDate(cycleStart)} to ${formatFullDate(cycleEnd)}`
        : undefined;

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

    // Since `computed.dueAmount` already subtracts `existingAdvance` against `storedDue` or `planFee`,
    // calculate only the unconsumed portion of `existingAdvance` so it is never kept twice.
    const grossChargeConsumedAgainstAdvance =
      storedDue > 0 ? storedDue : computed.dueAmount > 0 ? planFee : 0;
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
    const discount =
      typeof targetMember.discount === 'number' && targetMember.discount > 0
        ? targetMember.discount
        : 0;
    const netPlanCharge = Math.max(0, planFee - discount);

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
          finalAdvance = amount - preFreezeDue;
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
          let baseAnchor = targetMember.nextDueDate || todayIso;
          if (storedDue > 0 && netPlanCharge > 0) {
            const cyclesAlreadyInDue = Math.floor(storedDue / netPlanCharge);
            if (cyclesAlreadyInDue > 1) {
              let synced = baseAnchor;
              for (let i = 0; i < cyclesAlreadyInDue - 1; i++) {
                synced = calculateNextDueDate(
                  synced,
                  durationMonths,
                  settings.dueDatePolicy,
                  preferredDay
                );
              }
              baseAnchor = synced;
            }
          }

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
          let baseAnchor = targetMember.nextDueDate || todayIso;
          if (storedDue > 0 && netPlanCharge > 0) {
            const cyclesAlreadyInDue = Math.floor(storedDue / netPlanCharge);
            if (cyclesAlreadyInDue > 1) {
              let synced = baseAnchor;
              for (let i = 0; i < cyclesAlreadyInDue - 1; i++) {
                synced = calculateNextDueDate(
                  synced,
                  durationMonths,
                  settings.dueDatePolicy,
                  preferredDay
                );
              }
              baseAnchor = synced;
            }
          }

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
    const effectiveTotalFee =
      storedDue > 0 ? storedDue : computed.dueAmount > 0 ? planFee : amount;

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
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const newTotalPaid = Number(m.totalPaid || 0) + amount;
        const isAdmissionPaid: 'Waived' | 'Pending' | 'Paid' =
          m.admissionStatus === 'Waived'
            ? 'Waived'
            : (m.admissionFee || 0) === 0 ||
              (newTotalPaid >= (m.admissionFee || 0) &&
                (finalRemainingDue === 0 || finalRemainingDue <= netPlanCharge))
            ? 'Paid'
            : 'Pending';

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
          history: [historyItem, ...(m.history || [])],
        };
      })
    );

    setPayments((prev) => [newPayment, ...prev]);

    const cycleStart = parseFlexibleDate(targetMember.billingStartDate || targetMember.joinedDate);
    const cycleEnd = parseFlexibleDate(nextDueStr);
    const validityPeriod =
      !isNaN(cycleStart.getTime()) && !isNaN(cycleEnd.getTime())
        ? `${formatFullDate(cycleStart)} to ${formatFullDate(cycleEnd)}`
        : undefined;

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
    const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
    const refundAmount = targetTxn.amount;

    // 1. Mark transaction as Refunded
    const updatedPayments = payments.map((p) => {
      if (p.id !== targetTxn.id) return p;
      return {
        ...p,
        status: 'Refunded' as const,
        refundedAt: refundTimeStr,
        refundReason: reason,
      };
    });

    // 2. Adjust target member's financial state
    const updatedMembers = members.map((m) => {
      if (m.id !== targetTxn.memberId) return m;

      const isAdvanceCreditAutoRenewal = targetTxn.subMode === 'Advance Credit';
      const existingAdvance = Number(m.advanceCredit || 0);

      // If this transaction was a synthetic Advance Credit auto-renewal, no cash was received
      // in this transaction (and totalPaid was not incremented when it was booked), so do not subtract from totalPaid.
      const newTotalPaid = isAdvanceCreditAutoRenewal
        ? Math.max(0, Number(m.totalPaid || 0))
        : Math.max(0, Number(m.totalPaid || 0) - refundAmount);

      const planFee = Number(m.planFee || settings.monthlyFee || 500);
      const discount = typeof m.discount === 'number' && m.discount > 0 ? m.discount : 0;
      const netCharge = Math.max(0, planFee - discount);
      const durationMonths = resolvePlanDurationMonths(
        targetTxn.planName || m.plan,
        settings,
        m.planDurationMonths
      );
      const cyclesInTxn = netCharge > 0 ? Math.floor(refundAmount / netCharge) : 1;

      let newAdvance = 0;
      let newDue = m.dueAmount;
      let restoredNextDueDate = m.nextDueDate;
      let restoredLastBilledPeriod = m.lastBilledPeriod;

      if (isAdvanceCreditAutoRenewal) {
        // Cancelling an auto-renewal via advance credit:
        // Restore the consumed prepaid credit back to advanceCredit!
        // Do NOT invent debt in dueAmount.
        newAdvance = existingAdvance + refundAmount;
        newDue = m.dueAmount;

        // Rewind nextDueDate back to the anchor before this auto-renewal
        restoredNextDueDate =
          targetTxn.previousNextDueDate ||
          (m.nextDueDate ? rewindDueDate(m.nextDueDate, durationMonths) : m.nextDueDate) ||
          m.nextDueDate;

        if (targetTxn.previousLastBilledPeriod) {
          restoredLastBilledPeriod = targetTxn.previousLastBilledPeriod;
        } else if (restoredNextDueDate) {
          const parsedRestored = parseFlexibleDate(restoredNextDueDate);
          if (!isNaN(parsedRestored.getTime())) {
            const prevPeriodDate = new Date(
              parsedRestored.getFullYear(),
              parsedRestored.getMonth() - 1,
              1
            );
            restoredLastBilledPeriod = formatMonthYearPeriod(prevPeriodDate);
          }
        }
      } else {
        // Normal cash / UPI transaction refund
        // Check whether this transaction was an advance payment for a FUTURE cycle,
        // or settling an already due / elapsed cycle:
        const wasAdvancePayment = Boolean(
          targetTxn.previousNextDueDate &&
          targetTxn.previousNextDueDate > (targetTxn.createdAt?.slice(0, 10) || refundTimeStr.slice(0, 10))
        );

        if (wasAdvancePayment) {
          // Advance payment refund cancels the future cycle:
          // do not increase dueAmount because that future period hasn't arrived yet.
          if (existingAdvance >= refundAmount) {
            newAdvance = existingAdvance - refundAmount;
          } else {
            newAdvance = 0;
          }
        } else {
          // Settling an active/past cycle: restore the unpaid debt into dueAmount.
          if (existingAdvance >= refundAmount) {
            newAdvance = existingAdvance - refundAmount;
          } else {
            const remainingRefund = refundAmount - existingAdvance;
            newAdvance = 0;
            newDue = m.dueAmount + remainingRefund;
          }
        }

        // Roll back nextDueDate ONLY if it was an advance payment (cancelling the future cycle).
        // If it settled an active/past cycle, the debt is now stored in `newDue`, so
        // nextDueDate remains at the start of the next cycle to prevent double-booking by accrual.
        // When rewinding advance cycles, rewind ONLY by the cycles covered in this transaction
        // so other unrelated prepaid advance cycles are not dropped!
        if (wasAdvancePayment && m.nextDueDate && cyclesInTxn > 0) {
          const monthsToRewind = cyclesInTxn * durationMonths;
          restoredNextDueDate =
            rewindDueDate(m.nextDueDate, monthsToRewind) || targetTxn.previousNextDueDate || m.nextDueDate;
        }

        if (wasAdvancePayment && cyclesInTxn > 0 && restoredNextDueDate) {
          const parsedRestored = parseFlexibleDate(restoredNextDueDate);
          if (!isNaN(parsedRestored.getTime())) {
            const prevPeriodDate = new Date(
              parsedRestored.getFullYear(),
              parsedRestored.getMonth() - 1,
              1
            );
            restoredLastBilledPeriod = formatMonthYearPeriod(prevPeriodDate);
          }
        }
      }

      // Revert admission status if this refund leaves admission unpaid (Defect 3 fix)
      const restoredAdmissionStatus: 'Waived' | 'Pending' | 'Paid' =
        m.admissionStatus === 'Waived'
          ? 'Waived'
          : (m.admissionFee || 0) === 0
          ? 'Paid'
          : newTotalPaid >= (m.admissionFee || 0) && (newDue === 0 || newDue <= netCharge)
          ? 'Paid'
          : 'Pending';

      const newStatus: PaymentStatus =
        newDue > 0
          ? (newTotalPaid > 0 && newDue < netCharge ? 'PARTIAL' : 'PENDING')
          : 'PAID';

      const newDueStatusText =
        newDue > 0
          ? `Due ₹${newDue}`
          : newAdvance > 0
          ? `Advance: ₹${newAdvance}`
          : 'Fees Cleared';

      const refundHistoryItem: MemberHistoryItem = {
        id: generateUniqueId('HIS-REF'),
        monthYear: formatMonthYearPeriod(now),
        date: fullDateStr,
        status: 'Pending',
        details: isAdvanceCreditAutoRenewal
          ? `Auto-Renewal Cancelled: ₹${refundAmount} (${targetTxn.receiptNumber}) - Advance Credit Restored`
          : `Payment Refunded: ₹${refundAmount} (${targetTxn.receiptNumber}) - ${reason}`,
        amount: 0,
        totalFee: newDue,
        remainingBalance: newDue,
        planName: targetTxn.planName || m.plan,
        receiptNumber: targetTxn.receiptNumber,
      };

      // Also mark existing history item if present as Pending / Refunded (NOT 'Waived')
      const updatedHistory = (m.history || []).map((h) => {
        if (h.receiptNumber === targetTxn.receiptNumber) {
          return {
            ...h,
            status: 'Pending' as const,
            details: `${h.details} (REFUNDED)`,
          };
        }
        return h;
      });

      return {
        ...m,
        totalPaid: newTotalPaid,
        dueAmount: newDue,
        nextDueDate: restoredNextDueDate || m.nextDueDate,
        lastBilledPeriod: restoredLastBilledPeriod,
        advanceCredit: newAdvance > 0 ? newAdvance : undefined,
        admissionStatus: restoredAdmissionStatus,
        pausedDueAmount: m.isAbsent ? newDue : m.pausedDueAmount,
        status: newStatus,
        dueStatusText: newDueStatusText,
        updatedAt: refundTimeStr,
        history: [refundHistoryItem, ...updatedHistory],
      };
    });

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
    discount: number = 0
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
      admissionStatus: admissionFee === 0 || initialPaid >= totalInitialDue ? 'Paid' : 'Pending',
      photoUri,
      discount,
      advanceCredit: advanceCredit > 0 ? advanceCredit : undefined,
      billingStartDate: effectiveJoinIso,
      nextDueDate: nextDue,
      planDurationMonths: durationMonths,
      lastBilledPeriod: formatMonthYearPeriod(parsedJoinDate),
      updatedAt: now.toISOString(),
      history: historyList,
    };

    setMembers((prev) => [newMember, ...prev]);

    return { member: newMember, receipt };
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

    const oldNet = Math.max(0, (target.planFee || 500) - (target.discount || 0));
    const newNet = Math.max(0, updates.planFee - (updates.discount || 0));
    const planFeeDiff = newNet - oldNet;
    let admissionDiff = 0;
    if (typeof updates.admissionFee === 'number' && target.admissionStatus === 'Pending') {
      admissionDiff = updates.admissionFee - (target.admissionFee || 0);
    }
    const feeDiff = planFeeDiff + admissionDiff;
    const newDue = target.dueAmount > 0 ? Math.max(0, target.dueAmount + feeDiff) : 0;
    const newStatus = (newDue > 0 ? (target.totalPaid > 0 ? 'PARTIAL' : 'PENDING') : 'PAID') as PaymentStatus;
    const newDueStatusText =
      newDue > 0
        ? `Due ₹${newDue}`
        : target.advanceCredit && target.advanceCredit > 0
        ? `Advance: ₹${target.advanceCredit}`
        : 'Fees Cleared';

    const updatedMembers = members.map((m) => {
      if (m.id !== memberId) return m;
      const effectiveAdmissionFee =
        typeof updates.admissionFee === 'number' ? updates.admissionFee : m.admissionFee;
      const newAdmissionStatus: 'Paid' | 'Waived' | 'Pending' =
        m.admissionStatus === 'Waived'
          ? 'Waived'
          : (effectiveAdmissionFee || 0) === 0 || newDue === 0
          ? 'Paid'
          : m.admissionStatus;

      return {
        ...m,
        fullName: trimmedName,
        phone: cleanedPhone,
        initials,
        plan: updates.plan,
        planFee: updates.planFee,
        planDurationMonths: updates.planDurationMonths || m.planDurationMonths || 1,
        admissionFee: effectiveAdmissionFee,
        admissionStatus: newAdmissionStatus,
        discount: updates.discount || 0,
        dueAmount: newDue,
        status: newStatus,
        dueStatusText: newDueStatusText,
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

  // Waive Member Fee (Fixes missing waivedPeriods, lastBilledPeriod, and nextDueDate advancement)
  const waiveMemberFee = (memberId: string, reason = 'Fee waived by admin'): boolean => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return false;

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const currentPeriod = formatMonthYearPeriod(now);
    const fullDateStr = `${formatDate(now)} ${now.getFullYear()}`;
    const computed = computeMemberDueStatus(target, settings);
    const waivedAmount = computed.dueAmount > 0 ? computed.dueAmount : target.dueAmount;

    // If nothing is owed and nextDueDate is already in the future, do not advance or waive anything
    if (waivedAmount === 0 && (!target.nextDueDate || target.nextDueDate > todayIso)) {
      return false;
    }

    const durationMonths = resolvePlanDurationMonths(
      target.plan,
      settings,
      target.planDurationMonths
    );
    const parsedBase = parseFlexibleDate(
      target.joinedDate || target.billingStartDate
    );
    const preferredDay =
      !isNaN(parsedBase.getTime()) && parsedBase.getDate() > 0 ? parsedBase.getDate() : 1;

    let nextDueStr = target.nextDueDate;
    if (!nextDueStr || nextDueStr <= todayIso) {
      let cursor = nextDueStr || todayIso;
      while (cursor <= todayIso) {
        const nextCandidate = calculateNextDueDate(
          cursor,
          durationMonths,
          settings.dueDatePolicy,
          preferredDay
        );
        if (nextCandidate <= cursor) break;
        cursor = nextCandidate;
      }
      nextDueStr = cursor;
    }

    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: currentPeriod,
      date: fullDateStr,
      status: 'Waived',
      details: reason,
      amount: 0,
      totalFee: waivedAmount,
      remainingBalance: 0,
      planName: target.plan,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const updatedWaivedPeriods = Array.from(
          new Set([...(m.waivedPeriods || []), currentPeriod])
        );
        return {
          ...m,
          status: 'PAID',
          dueAmount: 0,
          dueStatusText: 'Waived',
          admissionStatus: m.admissionStatus === 'Pending' ? 'Waived' : m.admissionStatus,
          nextDueDate: nextDueStr,
          lastBilledPeriod: currentPeriod,
          waivedPeriods: updatedWaivedPeriods,
          updatedAt: now.toISOString(),
          history: [historyItem, ...(m.history || [])],
        };
      })
    );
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
          return {
            ...m,
            isAbsent: true,
            absentFrom: todayIso,
            absentUntil: undefined,
            pausedDueAmount: m.dueAmount,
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
          dueStatusText: restoredDue > 0 ? `Due ₹${restoredDue}` : 'Fees Cleared',
          updatedAt: now.toISOString(),
        };
      })
    );
    return true;
  };

  // Full Database Backup Export (Embeds portable Base64 data URIs for local avatars)
  const exportBackup = async (): Promise<GymBackupData> => {
    const portableMembers = await Promise.all(
      members.map(async (m) => {
        if (!m.photoUri) return m;
        const base64Uri = await readAvatarAsBase64DataUri(m.photoUri);
        return {
          ...m,
          photoUri: base64Uri || m.photoUri,
        };
      })
    );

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

  // Safe Database Restore (Validates app tag, migrates v2/v3 schema, advances sequences, chains write)
  const restoreBackup = async (backup: GymBackupData): Promise<boolean> => {
    if (
      !backup ||
      typeof backup !== 'object' ||
      backup.app !== 'RoyalGym' ||
      !Array.isArray(backup.members) ||
      !Array.isArray(backup.payments)
    ) {
      throw new Error('Invalid Royal Gym backup file structure.');
    }

    const mergedSettings: GymSettings = backup.settings
      ? {
          ...INITIAL_SETTINGS,
          ...backup.settings,
          plans:
            Array.isArray(backup.settings.plans) && backup.settings.plans.length > 0
              ? backup.settings.plans
              : settings.plans || DEFAULT_PLANS,
        }
      : settings;

    const migrated = migrateToV3({
      members: backup.members,
      payments: backup.payments,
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

    setMembers(migrated.members);
    setPayments(migrated.payments);
    setSettings(mergedSettings);

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: mergedSettings,
      members: migrated.members,
      payments: migrated.payments,
      receiptSeq: safeReceiptSeq,
      memberSeq: safeMemberSeq,
    };

    await enqueueEnvelopeWrite(envelope);
    await AsyncStorage.setItem(STORAGE_KEY_SETUP_ONBOARDING_DONE, 'true').catch(() => {});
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
  };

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
        undoDeleteMember,
        hasDeletedMemberToUndo: Boolean(deletedBackup),
        waiveMemberFee,
        toggleMemberAbsent,
        exportBackup,
        restoreBackup,
        updateSettings,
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
  undoDeleteMember: () => false,
  hasDeletedMemberToUndo: false,
  waiveMemberFee: () => false,
  toggleMemberAbsent: () => false,
  exportBackup: async () => ({} as GymBackupData),
  restoreBackup: async () => false,
  updateSettings: () => {},
};

export const useGym = (): GymContextType => {
  const context = useContext(GymContext);
  if (!context) {
    return FALLBACK_GYM_CONTEXT;
  }
  return context;
};