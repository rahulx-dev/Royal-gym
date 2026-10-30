export type PaymentStatus = 'PENDING' | 'PAID' | 'PARTIAL';
export type PaymentMode = 'UPI' | 'CASH';

export interface MemberHistoryItem {
  id: string;
  monthYear: string;
  date: string;
  status: 'Cleared' | 'Partial' | 'Waived' | 'Pending';
  details: string;
  amount: number;
  receiptNumber?: string;
}

export interface GymPlanConfig {
  id: string;
  name: string;
  durationMonths: number;
  fee: number;
  badge?: string;
  subtitle?: string;
}

export interface Member {
  id: string;
  fullName: string;
  phone: string;
  initials: string;
  status: PaymentStatus;
  dueAmount: number;
  dueStatusText: string;
  plan: string;
  planFee: number;
  totalPaid: number;
  joinedDate: string;
  admissionFee: number;
  admissionStatus: 'Paid' | 'Waived' | 'Pending';
  photoUri?: string;
  discount?: number;
  advanceCredit?: number;
  isArchived?: boolean;
  isAbsent?: boolean;
  absentFrom?: string;
  absentUntil?: string;
  pausedDueAmount?: number;
  waivedPeriods?: string[];
  billingStartDate?: string;
  nextDueDate?: string;
  planDurationMonths?: number;
  lastBilledPeriod?: string;
  history: MemberHistoryItem[];
}

export interface PaymentTransaction {
  id: string;
  receiptNumber: string;
  memberId: string;
  memberName: string;
  memberPhone: string;
  memberInitials: string;
  amount: number;
  mode: PaymentMode;
  subMode?: string;
  dateGroup: 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'EARLIER';
  dateStr: string;
  time: string;
  status: 'Completed' | 'Pending' | 'Refunded';
  remainingBalance?: number;
  createdAt?: string;
  dateConfidence?: 'exact' | 'legacy' | 'unknown';
}

export interface PaymentReceipt {
  receiptNumber: string;
  date: string;
  time: string;
  memberName: string;
  phone: string;
  memberId: string;
  amount: number;
  mode: PaymentMode;
  subMode?: string;
  plan: string;
  gymName: string;
  location: string;
  remainingDue: number;
}

export interface GymSettings {
  gymName: string;
  location: string;
  ownerName: string;
  phone: string;
  monthlyFee: number;
  quarterlyFee: number;
  admissionFee: number;
  dueDatePolicy: string;
  absentMonthPolicy: boolean;
  notificationReminders: boolean;
  dailySummaryTime: string;
  whatsAppTemplate: string;
  lastSynced?: string;
  isPasscodeEnabled?: boolean;
  plans: GymPlanConfig[];
}

export interface FinancialStats {
  totalCollected: number;
  thisMonthCollected: number;
  totalPending: number;
  settlementRatio: number; // 0 to 100
  activeCount: number;
  paidCount: number;
  pendingCount: number;
  collectionGrowthPct: number; // Real derived growth %
  outstandingRatePct: number; // Real derived %
}

export interface GymBackupData {
  app: 'RoyalGym';
  version: string;
  exportedAt: string;
  settings: GymSettings;
  members: Member[];
  payments: PaymentTransaction[];
  receiptSeq: number;
  memberSeq: number;
}

export interface DatabaseEnvelope {
  version: 3;
  timestamp: string;
  settings: GymSettings;
  members: Member[];
  payments: PaymentTransaction[];
  receiptSeq: number;
  memberSeq: number;
}