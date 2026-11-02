import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
} from '../types';
import {
  formatDate,
  formatTime,
  formatMonthYearPeriod,
  formatShortMonthYear,
  generateReceiptNumber,
  generateUniqueId,
  toLocalISODate,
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
  gymName: 'Royal Gym',
  location: 'Chandankiyari, Bokaro',
  gymAddress: 'Chandankiyari, Bokaro',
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
  const [isSessionUnlocked, setSessionUnlocked] = useState(true);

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
    const nextWrite = writeChainRef.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, serialized))
      .catch((err) => console.warn('DatabaseEnvelope write failed:', err));
    writeChainRef.current = nextWrite;
    return nextWrite;
  };

  const reserveReceiptNumber = (): string => {
    const current = receiptSeqRef.current;
    receiptSeqRef.current = current + 1;
    setReceiptSeq(current + 1);
    return generateReceiptNumber(current, 'RG');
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
              if (envelope.settings && envelope.settings.gymName) {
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
            return generateReceiptNumber(cur, 'RG');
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
    enqueueEnvelopeWrite(envelope);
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
        settings.dailySummaryTime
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
    const receiptNum = reserveReceiptNumber();
    const currentPeriod = formatMonthYearPeriod(now);
    const currentPeriodLabel = formatShortMonthYear(now);

    const existingAdvance = Math.max(0, Number(targetMember.advanceCredit || 0));
    const planFee = Number(targetMember.planFee || settings.monthlyFee || 500);
    const storedDue = Math.max(0, Number(targetMember.dueAmount || 0));

    // If storedDue > 0, that is the gross balance owed before applying any remaining advanceCredit.
    // If storedDue === 0, the member is paying for a newly due or early-renewal cycle of `planFee`.
    const grossRequired = storedDue > 0 ? storedDue : planFee;
    const paymentAmount = Math.max(0, grossRequired - existingAdvance);
    const remainingAdvance = Math.max(0, existingAdvance - grossRequired);

    const durationMonths = resolvePlanDurationMonths(
      targetMember.plan,
      settings,
      targetMember.planDurationMonths
    );
    const preferredDay = parseFlexibleDate(
      targetMember.joinedDate || targetMember.billingStartDate
    ).getDate();

    // Only advance nextDueDate if it was NOT already advanced when accruing `storedDue`
    let nextDueStr = targetMember.nextDueDate;
    const wasAlreadyAdvancedForAccruedDue =
      storedDue > 0 && Boolean(targetMember.nextDueDate && targetMember.nextDueDate > todayIso);

    if (!wasAlreadyAdvancedForAccruedDue) {
      let cursor = targetMember.nextDueDate || todayIso;
      do {
        cursor = calculateNextDueDate(
          cursor,
          durationMonths,
          settings.dueDatePolicy,
          preferredDay
        );
      } while (cursor <= todayIso);
      nextDueStr = cursor;
    }

    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: currentPeriod,
      date: fullDateStr,
      status: 'Cleared',
      details: `${targetMember.plan} fee cleared`,
      amount: paymentAmount,
      receiptNumber: receiptNum,
      mode,
      totalFee: grossRequired,
      remainingBalance: 0,
      planName: targetMember.plan,
    };

    const newPayment: PaymentTransaction = {
      id: generateUniqueId('TXN'),
      receiptNumber: receiptNum,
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
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        return {
          ...m,
          status: 'PAID',
          dueAmount: 0,
          dueStatusText: remainingAdvance > 0 ? `Advance: ₹${remainingAdvance}` : 'Fees Cleared',
          totalPaid: Number(m.totalPaid || 0) + paymentAmount,
          nextDueDate: nextDueStr,
          lastBilledPeriod: currentPeriod,
          advanceCredit: remainingAdvance > 0 ? remainingAdvance : undefined,
          pausedDueAmount: undefined,
          isAbsent: false,
          absentFrom: undefined,
          absentUntil: undefined,
          updatedAt: now.toISOString(),
          history: [historyItem, ...(m.history || [])],
        };
      })
    );

    setPayments((prev) => [newPayment, ...prev]);

    return {
      receiptNumber: receiptNum,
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

    const calc = calculateCustomPaymentDues(
      computed.dueAmount,
      amount,
      unconsumedAdvance
    );

    const status: 'Cleared' | 'Partial' = calc.remainingDue === 0 ? 'Cleared' : 'Partial';
    const effectiveTotalFee =
      storedDue > 0 ? storedDue : computed.dueAmount > 0 ? planFee : amount;

    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: currentPeriod,
      date: fullDateStr,
      status,
      details:
        note ||
        (status === 'Cleared' ? `${targetMember.plan} fee settled` : 'Partial payment recorded'),
      amount,
      receiptNumber: receiptNum,
      mode,
      totalFee: effectiveTotalFee,
      remainingBalance: calc.remainingDue,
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
      remainingBalance: calc.remainingDue,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
    };

    // Only advance nextDueDate when clearing an active due (`computed.dueAmount > 0`)
    // whose nextDueDate was NOT already advanced when `storedDue` was accrued.
    // If `computed.dueAmount === 0`, the entire payment is already credited to `calc.newAdvance`
    // and will be automatically consumed on `nextDueDate` by `processRecurringBilling`.
    let nextDueStr = targetMember.nextDueDate;
    const wasAlreadyAdvancedForAccruedDue =
      storedDue > 0 && Boolean(targetMember.nextDueDate && targetMember.nextDueDate > todayIso);

    if (computed.dueAmount > 0 && calc.remainingDue === 0 && !wasAlreadyAdvancedForAccruedDue) {
      const durationMonths = resolvePlanDurationMonths(
        targetMember.plan,
        settings,
        targetMember.planDurationMonths
      );
      const preferredDay = parseFlexibleDate(
        targetMember.joinedDate || targetMember.billingStartDate
      ).getDate();
      let cursor = targetMember.nextDueDate || todayIso;
      do {
        cursor = calculateNextDueDate(
          cursor,
          durationMonths,
          settings.dueDatePolicy,
          preferredDay
        );
      } while (cursor <= todayIso);
      nextDueStr = cursor;
    }

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        return {
          ...m,
          status: calc.newStatus,
          dueAmount: calc.remainingDue,
          dueStatusText: calc.dueStatusText,
          advanceCredit: calc.newAdvance > 0 ? calc.newAdvance : undefined,
          totalPaid: Number(m.totalPaid || 0) + amount,
          nextDueDate: nextDueStr,
          lastBilledPeriod:
            computed.dueAmount > 0 && calc.remainingDue === 0
              ? currentPeriod
              : m.lastBilledPeriod,
          updatedAt: now.toISOString(),
          history: [historyItem, ...(m.history || [])],
        };
      })
    );

    setPayments((prev) => [newPayment, ...prev]);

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
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location,
      remainingDue: calc.remainingDue,
    };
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

    const parsedJoinDate = joiningDate ? parseFlexibleDate(joiningDate) : now;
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
      admissionStatus: admissionFee === 0 || initialPaid >= admissionFee ? 'Paid' : 'Pending',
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

    // Permanent delete: clean up any previously overwritten deletedBackup's photo file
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

    const durationMonths = resolvePlanDurationMonths(
      target.plan,
      settings,
      target.planDurationMonths
    );
    const preferredDay = parseFlexibleDate(
      target.joinedDate || target.billingStartDate
    ).getDate();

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

        // Resuming from absence: restore pausedDueAmount and ensure past nextDueDate doesn't double-penalize
        const restoredDue =
          typeof m.pausedDueAmount === 'number' ? m.pausedDueAmount : m.dueAmount;
        let resumedNextDue = m.nextDueDate;
        if (!resumedNextDue || resumedNextDue <= todayIso) {
          if (restoredDue === 0) {
            const durationMonths = resolvePlanDurationMonths(
              m.plan,
              settings,
              m.planDurationMonths
            );
            const preferredDay = parseFlexibleDate(
              m.joinedDate || m.billingStartDate
            ).getDate();
            resumedNextDue = calculateNextDueDate(
              todayIso,
              durationMonths,
              settings.dueDatePolicy,
              preferredDay
            );
          } else {
            resumedNextDue = todayIso;
          }
        }

        return {
          ...m,
          isAbsent: false,
          absentFrom: undefined,
          absentUntil: todayIso,
          dueAmount: restoredDue,
          pausedDueAmount: undefined,
          nextDueDate: resumedNextDue,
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
      (backup.app && backup.app !== 'RoyalGym') ||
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
      if (newSettings.plans && newSettings.plans.length > 0) {
        const p1 = newSettings.plans.find((p) => p.durationMonths === 1) || newSettings.plans[0];
        const p2 = newSettings.plans.find((p) => p.durationMonths === 3) || newSettings.plans[1];
        if (p1) updated.monthlyFee = p1.fee;
        if (p2) updated.quarterlyFee = p2.fee;
      }
      return updated;
    });
  };

  // Factory Reset Local Records (Chains write & cleans up local avatar files)
  const resetToSampleData = () => {
    const oldPhotos = members.map((m) => m.photoUri).filter(Boolean) as string[];
    for (const uri of oldPhotos) {
      deleteLocalAvatarFile(uri).catch(() => {});
    }

    setMembers(INITIAL_MEMBERS);
    setPayments(INITIAL_PAYMENTS);
    setSettings(INITIAL_SETTINGS);
    setDeletedBackup(null);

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

    enqueueEnvelopeWrite(envelope);
    AsyncStorage.multiRemove([
      STORAGE_KEY_MEMBERS,
      STORAGE_KEY_PAYMENTS,
      STORAGE_KEY_SETTINGS,
      STORAGE_KEY_RECEIPT_SEQ,
      STORAGE_KEY_MEMBER_SEQ,
      '@royal_gym_members_v1',
      '@royal_gym_payments_v1',
      '@royal_gym_settings_v1',
      '@royal_gym_google_onboarding_done_v1',
      '@royal_gym_google_user_v1',
      '@royal_gym_sync_queue_v1',
    ]).catch(() => {});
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
      }}
    >
      {children}
    </GymContext.Provider>
  );
};

const FALLBACK_STATS: FinancialStats = {
  totalCollected: 0,
  thisMonthCollected: 0,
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
  isSessionUnlocked: true,
  setSessionUnlocked: () => {},
  markMemberPaid: () => null,
  recordCustomPayment: () => null,
  addMember: () => ({ member: {} as Member, receipt: null }),
  updateMemberPhoto: () => {},
  deleteMember: () => false,
  undoDeleteMember: () => false,
  hasDeletedMemberToUndo: false,
  waiveMemberFee: () => false,
  toggleMemberAbsent: () => false,
  exportBackup: async () => ({} as GymBackupData),
  restoreBackup: async () => false,
  updateSettings: () => {},
  resetToSampleData: () => {},
};

export const useGym = (): GymContextType => {
  const context = useContext(GymContext);
  if (!context) {
    return FALLBACK_GYM_CONTEXT;
  }
  return context;
};