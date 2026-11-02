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
  isPasscodeEnabled: false,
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
          // Fallback legacy migration from v2 keys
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

        // Persist immediately on first launch or after rollover mutations
        if (!storedEnvelope || hasBillingRollover) {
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
    const serialized = JSON.stringify(envelope);
    writeChainRef.current = writeChainRef.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, serialized))
      .catch((err) => console.warn('DatabaseEnvelope write failed:', err));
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
        members,
        settings.notificationReminders,
        settings.dailySummaryTime
      ).catch((err) => console.warn('[Notifications] sync failed:', err));
    }, 800);
    return () => clearTimeout(timer);
  }, [members, settings, isHydrated]);

  // Mark Member Paid
  const markMemberPaid = (memberId: string, mode: PaymentMode = 'UPI'): PaymentReceipt | null => {
    const targetMember = members.find((m) => m.id === memberId);
    if (!targetMember) return null;

    const computed = computeMemberDueStatus(targetMember, settings);
    const existingAdvance = Number(targetMember.advanceCredit || 0);
    const planFee = Number(targetMember.planFee || settings.monthlyFee);
    const requiredAmount = computed.dueAmount > 0 ? computed.dueAmount : planFee;
    const paymentAmount = Math.max(0, requiredAmount - existingAdvance);

    const now = new Date();
    const dateStr = formatDate(now);
    const timeStr = formatTime(now);
    const receiptNum = reserveReceiptNumber();

    const currentPeriodLabel = formatShortMonthYear(now);
    const durationMonths = resolvePlanDurationMonths(
      targetMember.plan,
      settings,
      targetMember.planDurationMonths
    );

    let nextDueStr = targetMember.nextDueDate;
    if (targetMember.nextDueDate) {
      nextDueStr = calculateNextDueDate(targetMember.nextDueDate, durationMonths);
    } else {
      nextDueStr = calculateNextDueDate(toLocalISODate(now), durationMonths);
    }

    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: formatMonthYearPeriod(now),
      date: dateStr,
      status: 'Cleared',
      details: `${targetMember.plan} fee cleared`,
      amount: paymentAmount,
      receiptNumber: receiptNum,
      mode,
      totalFee: requiredAmount,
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
      totalFee: requiredAmount,
      mode,
      planName: targetMember.plan,
      periodLabel: currentPeriodLabel,
      dateGroup: 'TODAY',
      dateStr,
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
          dueStatusText: 'Paid',
          totalPaid: Number(m.totalPaid || 0) + paymentAmount,
          nextDueDate: nextDueStr,
          lastBilledPeriod: toLocalISODate(now).slice(0, 7),
          advanceCredit: 0,
          isAbsent: false,
          absentFrom: undefined,
          absentUntil: undefined,
          updatedAt: now.toISOString(),
          history: [historyItem, ...m.history],
        };
      })
    );

    setPayments((prev) => [newPayment, ...prev]);

    return {
      receiptNumber: receiptNum,
      date: dateStr,
      time: timeStr,
      memberName: targetMember.fullName,
      phone: targetMember.phone,
      memberId: targetMember.id,
      amount: paymentAmount,
      totalFee: requiredAmount,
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
    const existingAdvance = Number(targetMember.advanceCredit || 0);
    const now = new Date();
    const dateStr = formatDate(now);
    const timeStr = formatTime(now);
    const receiptNum = reserveReceiptNumber();
    const currentPeriodLabel = formatShortMonthYear(now);

    const calc = calculateCustomPaymentDues(
      computed.dueAmount,
      amount,
      existingAdvance
    );

    const status: 'Cleared' | 'Partial' = calc.remainingDue === 0 ? 'Cleared' : 'Partial';

    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: formatMonthYearPeriod(now),
      date: dateStr,
      status,
      details: note || (status === 'Cleared' ? `${targetMember.plan} fee settled` : 'Partial payment recorded'),
      amount,
      receiptNumber: receiptNum,
      mode,
      totalFee: computed.dueAmount,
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
      totalFee: computed.dueAmount,
      mode,
      planName: targetMember.plan,
      periodLabel: currentPeriodLabel,
      dateGroup: 'TODAY',
      dateStr,
      time: timeStr,
      status: 'Completed',
      remainingBalance: calc.remainingDue,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
    };

    let nextDueStr = targetMember.nextDueDate;
    if (calc.remainingDue === 0 && targetMember.nextDueDate) {
      const durationMonths = resolvePlanDurationMonths(
      targetMember.plan,
      settings,
      targetMember.planDurationMonths
    );
      nextDueStr = calculateNextDueDate(targetMember.nextDueDate, durationMonths);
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
          updatedAt: now.toISOString(),
          history: [historyItem, ...m.history],
        };
      })
    );

    setPayments((prev) => [newPayment, ...prev]);

    return {
      receiptNumber: receiptNum,
      date: dateStr,
      time: timeStr,
      memberName: targetMember.fullName,
      phone: targetMember.phone,
      memberId: targetMember.id,
      amount,
      totalFee: computed.dueAmount,
      mode,
      plan: targetMember.plan,
      periodLabel: currentPeriodLabel,
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location,
      remainingDue: calc.remainingDue,
    };
  };

  // Add Member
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

    const effectiveJoinDate = joiningDate || toLocalISODate(now);
    const durationMonths = resolvePlanDurationMonths(plan, settings);
    const nextDue = calculateNextDueDate(effectiveJoinDate, durationMonths);

    const totalInitialDue = Math.max(0, planFee + admissionFee - discount);
    const remainingDue = Math.max(0, totalInitialDue - initialPaid);
    const advanceCredit = Math.max(0, initialPaid - totalInitialDue);

    let initialStatus: Member['status'] = 'PENDING';
    let dueStatusText = 'Due Today';
    if (remainingDue === 0) {
      initialStatus = 'PAID';
      dueStatusText = 'Paid';
    } else if (initialPaid > 0) {
      initialStatus = 'PARTIAL';
      dueStatusText = `₹${remainingDue} Due`;
    }

    let receipt: PaymentReceipt | null = null;
    const historyList: MemberHistoryItem[] = [];

    if (initialPaid > 0) {
      const receiptNum = reserveReceiptNumber();
      const dateStr = formatDate(now);
      const timeStr = formatTime(now);

      const historyItem: MemberHistoryItem = {
        id: generateUniqueId('HIS'),
        monthYear: formatMonthYearPeriod(now),
        date: dateStr,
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
        dateStr,
        time: timeStr,
        status: 'Completed',
        remainingBalance: remainingDue,
        createdAt: now.toISOString(),
        dateConfidence: 'exact',
      };
      setPayments((prev) => [paymentTxn, ...prev]);

      receipt = {
        receiptNumber: receiptNum,
        date: dateStr,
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
      joinedDate: effectiveJoinDate,
      admissionFee,
      admissionStatus: admissionFee === 0 || initialPaid >= admissionFee ? 'Paid' : 'Pending',
      photoUri,
      discount,
      advanceCredit,
      billingStartDate: effectiveJoinDate,
      nextDueDate: nextDue,
      planDurationMonths: durationMonths,
      lastBilledPeriod: effectiveJoinDate.slice(0, 7),
      updatedAt: now.toISOString(),
      history: historyList,
    };

    setMembers((prev) => [newMember, ...prev]);

    return { member: newMember, receipt };
  };

  const updateMemberPhoto = (memberId: string, photoUri?: string) => {
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, photoUri, updatedAt: new Date().toISOString() } : m))
    );
  };

  const deleteMember = (memberId: string, purgePayments = false): boolean => {
    const idx = members.findIndex((m) => m.id === memberId);
    if (idx === -1) return false;

    const toDelete = members[idx];
    const purged = purgePayments ? payments.filter((p) => p.memberId === memberId) : [];

    setDeletedBackup({
      member: toDelete,
      index: idx,
      purgedPayments: purged,
    });

    setMembers((prev) => prev.filter((m) => m.id !== memberId));
    if (purgePayments) {
      setPayments((prev) => prev.filter((p) => p.memberId !== memberId));
    }
    return true;
  };

  const undoDeleteMember = (): boolean => {
    if (!deletedBackup) return false;
    const { member, index, purgedPayments } = deletedBackup;

    setMembers((prev) => {
      const copy = [...prev];
      copy.splice(Math.min(index, copy.length), 0, member);
      return copy;
    });

    if (purgedPayments.length > 0) {
      setPayments((prev) => [...purgedPayments, ...prev]);
    }

    setDeletedBackup(null);
    return true;
  };

  const waiveMemberFee = (memberId: string, reason = 'Fee waived by admin'): boolean => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return false;

    const now = new Date();
    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('HIS'),
      monthYear: formatMonthYearPeriod(now),
      date: formatDate(now),
      status: 'Waived',
      details: reason,
      amount: 0,
      totalFee: target.dueAmount,
      remainingBalance: 0,
      planName: target.plan,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        return {
          ...m,
          status: 'PAID',
          dueAmount: 0,
          dueStatusText: 'Waived',
          updatedAt: now.toISOString(),
          history: [historyItem, ...m.history],
        };
      })
    );
    return true;
  };

  const toggleMemberAbsent = (memberId: string): boolean => {
    const target = members.find((m) => m.id === memberId);
    if (!target) return false;

    const isGoingAbsent = !target.isAbsent;
    const now = new Date();

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        return {
          ...m,
          isAbsent: isGoingAbsent,
          absentFrom: isGoingAbsent ? toLocalISODate(now) : undefined,
          absentUntil: undefined,
          dueStatusText: isGoingAbsent ? 'Paused (Absent)' : m.dueAmount > 0 ? `₹${m.dueAmount} Due` : 'Paid',
          updatedAt: now.toISOString(),
        };
      })
    );
    return true;
  };

  // Full Database Backup Export (Zero Server)
  const exportBackup = async (): Promise<GymBackupData> => {
    return {
      app: 'RoyalGym',
      version: '3.0',
      exportedAt: new Date().toISOString(),
      settings,
      members,
      payments,
      receiptSeq: Math.max(receiptSeq, receiptSeqRef.current),
      memberSeq: Math.max(memberSeq, memberSeqRef.current),
    };
  };

  // Safe Database Restore (Zero Server)
  const restoreBackup = async (backup: GymBackupData): Promise<boolean> => {
    if (!backup || !Array.isArray(backup.members) || !Array.isArray(backup.payments)) {
      throw new Error('Invalid Royal Gym backup file structure.');
    }

    const safeReceiptSeq = computeSafeReceiptSeq(
      backup.receiptSeq || receiptSeqRef.current,
      backup.payments
    );
    const safeMemberSeq = computeSafeMemberSeq(
      backup.memberSeq || memberSeqRef.current,
      backup.members
    );

    receiptSeqRef.current = safeReceiptSeq;
    setReceiptSeq(safeReceiptSeq);
    memberSeqRef.current = safeMemberSeq;
    setMemberSeq(safeMemberSeq);

    const mergedSettings = backup.settings
      ? { ...INITIAL_SETTINGS, ...backup.settings }
      : settings;

    setMembers(backup.members);
    setPayments(backup.payments);
    setSettings(mergedSettings);

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: mergedSettings,
      members: backup.members,
      payments: backup.payments,
      receiptSeq: safeReceiptSeq,
      memberSeq: safeMemberSeq,
    };
    await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope));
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

  // Factory Reset Local Records
  const resetToSampleData = () => {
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
    AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope)).catch(() => {});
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
