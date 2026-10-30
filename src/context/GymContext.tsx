import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Member,
  PaymentTransaction,
  GymSettings,
  FinancialStats,
  PaymentReceipt,
  PaymentMode,
} from '../types';
import {
  formatDate,
  formatTime,
  generateReceiptNumber,
} from '../utils/format';

const STORAGE_KEY_MEMBERS = '@royal_gym_members_v1';
const STORAGE_KEY_PAYMENTS = '@royal_gym_payments_v1';
const STORAGE_KEY_SETTINGS = '@royal_gym_settings_v1';

const INITIAL_MEMBERS: Member[] = [
  {
    id: 'M-102',
    fullName: 'Vikram Verma',
    initials: 'VV',
    phone: '9425067119',
    status: 'PENDING',
    dueAmount: 200,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 300,
    joinedDate: '12 Jan 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-201',
        monthYear: 'August 2024',
        date: '04 Aug',
        status: 'Partial',
        details: '04 Aug • Due ₹200 • UPI',
        amount: 300,
        receiptNumber: 'RG-2024-0892',
      },
      {
        id: 'H-202',
        monthYear: 'July 2024',
        date: '06 Jul',
        status: 'Cleared',
        details: '06 Jul • UPI',
        amount: 500,
        receiptNumber: 'RG-2024-0751',
      },
    ],
  },
  {
    id: 'M-101',
    fullName: 'Rajesh Sharma',
    initials: 'RS',
    phone: '9826012345',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: '3d overdue',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 0,
    joinedDate: '15 Aug 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-101',
        monthYear: 'September 2024',
        date: '15 Sep',
        status: 'Cleared',
        details: '15 Sep • Cash',
        amount: 500,
        receiptNumber: 'RG-2024-0915',
      },
    ],
  },
  {
    id: 'M-103',
    fullName: 'Amit Patel',
    initials: 'AP',
    phone: '9876543210',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Quarterly Plan',
    planFee: 1400,
    totalPaid: 1400,
    joinedDate: '01 Jun 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-301',
        monthYear: 'Quarter Jun-Aug',
        date: '01 Jun',
        status: 'Cleared',
        details: '01 Jun • Admission ₹800 + Fee ₹1400',
        amount: 2200,
        receiptNumber: 'RG-2024-0601',
      },
    ],
  },
  {
    id: 'M-104',
    fullName: 'Sneha Rao',
    initials: 'SR',
    phone: '9123456789',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '10 Feb 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-401',
        monthYear: 'August 2024',
        date: '01 Aug',
        status: 'Cleared',
        details: '01 Aug • UPI',
        amount: 500,
        receiptNumber: 'RG-2024-0801',
      },
    ],
  },
];

const INITIAL_PAYMENTS: PaymentTransaction[] = [
  {
    id: 'TXN-101',
    receiptNumber: 'RG-2026-1048',
    memberId: 'M-103',
    memberName: 'Amit Patel',
    memberPhone: '9876543210',
    memberInitials: 'AP',
    amount: 1400,
    mode: 'UPI',
    dateGroup: 'TODAY',
    dateStr: formatDate(),
    time: '10:15 AM',
    status: 'Completed',
    remainingBalance: 0,
  },
  {
    id: 'TXN-102',
    receiptNumber: 'RG-2026-1047',
    memberId: 'M-104',
    memberName: 'Sneha Rao',
    memberPhone: '9123456789',
    memberInitials: 'SR',
    amount: 500,
    mode: 'UPI',
    dateGroup: 'TODAY',
    dateStr: formatDate(),
    time: '09:30 AM',
    status: 'Completed',
    remainingBalance: 0,
  },
  {
    id: 'TXN-103',
    receiptNumber: 'RG-2026-1046',
    memberId: 'M-102',
    memberName: 'Vikram Verma',
    memberPhone: '9425067119',
    memberInitials: 'VV',
    amount: 300,
    mode: 'CASH',
    dateGroup: 'YESTERDAY',
    dateStr: 'Yesterday',
    time: '05:45 PM',
    status: 'Completed',
    remainingBalance: 200,
  },
];

const INITIAL_SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Chandankiyari bokaro jharkhand',
  ownerName: 'Gym Admin',
  phone: '9826012345',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 800,
  dueDatePolicy: '1st of every month',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '09:00 PM',
  whatsAppTemplate:
    'Hello {name}, reminder from {gym} for your pending fee of {amount}. Please clear it at your earliest. Thank you!',
};

interface GymContextType {
  members: Member[];
  payments: PaymentTransaction[];
  settings: GymSettings;
  stats: FinancialStats;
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
    initialPaid: number
  ) => Member;
  deleteMember: (memberId: string) => boolean;
  undoDeleteMember: () => boolean;
  hasDeletedMemberToUndo: boolean;
  updateSettings: (newSettings: Partial<GymSettings>) => void;
  resetToSampleData: () => void;
}

const GymContext = createContext<GymContextType | null>(null);

export const GymProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [members, setMembers] = useState<Member[]>(INITIAL_MEMBERS);
  const [payments, setPayments] = useState<PaymentTransaction[]>(INITIAL_PAYMENTS);
  const [settings, setSettings] = useState<GymSettings>(INITIAL_SETTINGS);
  const [deletedBackup, setDeletedBackup] = useState<{ member: Member; index: number } | null>(null);
  const [receiptSeq, setReceiptSeq] = useState(1049);

  // Load from AsyncStorage on mount
  useEffect(() => {
    (async () => {
      try {
        const storedMembers = await AsyncStorage.getItem(STORAGE_KEY_MEMBERS);
        const storedPayments = await AsyncStorage.getItem(STORAGE_KEY_PAYMENTS);
        const storedSettings = await AsyncStorage.getItem(STORAGE_KEY_SETTINGS);

        if (storedMembers) setMembers(JSON.parse(storedMembers));
        if (storedPayments) setPayments(JSON.parse(storedPayments));
        if (storedSettings) setSettings(JSON.parse(storedSettings));
      } catch (err) {
        console.warn('AsyncStorage load failed:', err);
      }
    })();
  }, []);

  // Save changes to AsyncStorage
  useEffect(() => {
    AsyncStorage.setItem(STORAGE_KEY_MEMBERS, JSON.stringify(members)).catch(() => {});
  }, [members]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(payments)).catch(() => {});
  }, [payments]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings)).catch(() => {});
  }, [settings]);

  // Reactive Financial Stats Calculation
  const stats: FinancialStats = useMemo(() => {
    const totalCollected = payments.reduce((acc, curr) => acc + curr.amount, 0);
    const totalPending = members.reduce((acc, curr) => acc + curr.dueAmount, 0);
    const totalRevenueTarget = totalCollected + totalPending;
    const settlementRatio =
      totalRevenueTarget > 0 ? Math.round((totalCollected / totalRevenueTarget) * 100) : 100;

    const activeCount = members.length;
    const paidCount = members.filter((m) => m.dueAmount === 0).length;
    const pendingCount = members.filter((m) => m.dueAmount > 0).length;

    return {
      totalCollected,
      totalPending,
      settlementRatio,
      activeCount,
      paidCount,
      pendingCount,
    };
  }, [members, payments]);

  // Quick Mark Member Paid
  const markMemberPaid = (memberId: string, mode: PaymentMode = 'UPI'): PaymentReceipt | null => {
    const member = members.find((m) => m.id === memberId);
    if (!member || member.dueAmount <= 0) return null;

    const amountPaid = member.dueAmount;
    const receiptNumber = generateReceiptNumber(receiptSeq, 'RG');
    setReceiptSeq((s) => s + 1);

    const now = new Date();
    const historyItem = {
      id: `H-${Date.now()}`,
      monthYear: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      date: formatDate(now),
      status: 'Cleared' as const,
      details: `${formatDate(now)} • Full Clearance • ${mode}`,
      amount: amountPaid,
      receiptNumber,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          return {
            ...m,
            dueAmount: 0,
            status: 'PAID',
            dueStatusText: 'Fees Cleared',
            totalPaid: m.totalPaid + amountPaid,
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
      mode,
      dateGroup: 'TODAY',
      dateStr: formatDate(now),
      time: formatTime(now),
      status: 'Completed',
      remainingBalance: 0,
    };

    setPayments((prev) => [newTxn, ...prev]);

    return {
      receiptNumber,
      date: formatDate(now),
      time: formatTime(now),
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount: amountPaid,
      mode,
      plan: member.plan,
      gymName: settings.gymName,
      location: settings.location,
      remainingDue: 0,
    };
  };

  // Record Custom Partial or Full Payment
  const recordCustomPayment = (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ): PaymentReceipt | null => {
    const member = members.find((m) => m.id === memberId);
    if (!member || amount <= 0) return null;

    const receiptNumber = generateReceiptNumber(receiptSeq, 'RG');
    setReceiptSeq((s) => s + 1);

    const now = new Date();
    const remainingDue = Math.max(0, member.dueAmount - amount);
    const newStatus = remainingDue === 0 ? ('PAID' as const) : ('PARTIAL' as const);

    const historyItem = {
      id: `H-${Date.now()}`,
      monthYear: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      date: formatDate(now),
      status: remainingDue === 0 ? ('Cleared' as const) : ('Partial' as const),
      details: note || `${formatDate(now)} • ${mode} payment`,
      amount,
      receiptNumber,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          return {
            ...m,
            dueAmount: remainingDue,
            status: newStatus,
            dueStatusText: remainingDue === 0 ? 'Fees Cleared' : `₹${remainingDue} remaining`,
            totalPaid: m.totalPaid + amount,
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
      mode,
      dateGroup: 'TODAY',
      dateStr: formatDate(now),
      time: formatTime(now),
      status: 'Completed',
      remainingBalance: remainingDue,
    };

    setPayments((prev) => [newTxn, ...prev]);

    return {
      receiptNumber,
      date: formatDate(now),
      time: formatTime(now),
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount,
      mode,
      plan: member.plan,
      gymName: settings.gymName,
      location: settings.location,
      remainingDue,
    };
  };

  // Add Member
  const addMember = (
    name: string,
    phone: string,
    plan: string,
    planFee: number,
    admissionFee: number,
    initialPaid: number
  ): Member => {
    const totalRequired = planFee + admissionFee;
    const dueAmount = Math.max(0, totalRequired - initialPaid);
    const id = `M-${100 + members.length + 1}`;
    const initials = name
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    const newMember: Member = {
      id,
      fullName: name,
      phone,
      initials,
      status: dueAmount === 0 ? 'PAID' : 'PENDING',
      dueAmount,
      dueStatusText: dueAmount === 0 ? 'Fees Cleared' : `Due ₹${dueAmount}`,
      plan,
      planFee,
      totalPaid: initialPaid,
      joinedDate: formatDate(new Date()),
      admissionFee,
      admissionStatus: initialPaid >= admissionFee ? 'Paid' : 'Pending',
      history:
        initialPaid > 0
          ? [
              {
                id: `H-${Date.now()}`,
                monthYear: 'Initial Admission',
                date: formatDate(new Date()),
                status: dueAmount === 0 ? 'Cleared' : 'Partial',
                details: `Admission Payment: ₹${initialPaid}`,
                amount: initialPaid,
              },
            ]
          : [],
    };

    setMembers((prev) => [newMember, ...prev]);

    if (initialPaid > 0) {
      const receiptNumber = generateReceiptNumber(receiptSeq, 'RG');
      setReceiptSeq((s) => s + 1);
      const newTxn: PaymentTransaction = {
        id: `TXN-${Date.now()}`,
        receiptNumber,
        memberId: id,
        memberName: name,
        memberPhone: phone,
        memberInitials: initials,
        amount: initialPaid,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: formatDate(),
        time: formatTime(),
        status: 'Completed',
        remainingBalance: dueAmount,
      };
      setPayments((prev) => [newTxn, ...prev]);
    }

    return newMember;
  };

  // Delete Member with Undo Window
  const deleteMember = (memberId: string): boolean => {
    const idx = members.findIndex((m) => m.id === memberId);
    if (idx === -1) return false;
    const target = members[idx];
    setDeletedBackup({ member: target, index: idx });
    setMembers((prev) => prev.filter((m) => m.id !== memberId));

    setTimeout(() => {
      setDeletedBackup((curr) => (curr?.member.id === memberId ? null : curr));
    }, 6000);

    return true;
  };

  const undoDeleteMember = (): boolean => {
    if (!deletedBackup) return false;
    setMembers((prev) => {
      const copy = [...prev];
      copy.splice(deletedBackup.index, 0, deletedBackup.member);
      return copy;
    });
    setDeletedBackup(null);
    return true;
  };

  const updateSettings = (newSettings: Partial<GymSettings>) => {
    setSettings((prev) => ({ ...prev, ...newSettings }));
  };

  const resetToSampleData = () => {
    setMembers(INITIAL_MEMBERS);
    setPayments(INITIAL_PAYMENTS);
    setSettings(INITIAL_SETTINGS);
  };

  return (
    <GymContext.Provider
      value={{
        members,
        payments,
        settings,
        stats,
        markMemberPaid,
        recordCustomPayment,
        addMember,
        deleteMember,
        undoDeleteMember,
        hasDeletedMemberToUndo: Boolean(deletedBackup),
        updateSettings,
        resetToSampleData,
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
