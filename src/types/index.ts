export type TabType = 'overview' | 'members' | 'payments' | 'settings';

export interface MemberHistoryItem {
  id: string;
  monthYear: string;
  date: string;
  status: 'Cleared' | 'Partial' | 'Waived';
  details: string;
  amount: number;
  receiptNumber?: string;
}

export interface Member {
  id: string;
  fullName: string;
  phone: string;
  initials: string;
  status: 'PAID' | 'PENDING';
  dueAmount: number;
  dueStatusText: string;
  plan: string;
  planFee: number;
  totalPaid: number;
  joinedDate: string; // e.g. "12 Jan 2024"
  admissionFee: number;
  admissionStatus: 'Paid' | 'Pending';
  history: MemberHistoryItem[];
}

export interface PaymentTransaction {
  id: string;
  receiptNumber: string; // Sequential e.g. "KF-2026-1001"
  memberId: string;
  memberName: string;
  memberPhone: string;
  memberInitials: string;
  amount: number;
  mode: 'UPI' | 'CASH';
  subMode: string;
  dateGroup: 'TODAY' | 'YESTERDAY' | 'EARLIER';
  dateStr: string; // e.g. "29 Oct 2026"
  time: string; // e.g. "10:30 AM"
  status: 'PAID' | 'PARTIAL';
  remainingBalance: number;
  note?: string;
}

export interface GymSettings {
  gymName: string;
  location: string;
  ownerName: string;
  phone: string;
  monthlyFee: number;
  quarterlyFee: number;
  admissionFee: number;
  dueDatePolicy: string; // e.g. "5th of month"
  absentMonthPolicy: boolean;
  notificationReminders: boolean;
  autoWhatsApp: boolean;
  dailySummaryTime: string;
  lastSynced: string;
  whatsAppTemplate: string;
}

export interface PaymentReceipt {
  receiptNumber: string;
  memberId: string;
  memberName: string;
  memberPhone: string;
  amount: number;
  mode: 'UPI' | 'CASH';
  date: string;
  time: string;
  remainingDue: number;
  gymName: string;
}
