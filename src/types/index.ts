export type PaymentStatus = 'PENDING' | 'PAID' | 'PARTIAL';
export type PaymentMode = 'UPI' | 'CASH';

export interface GoogleAuthUser {
  email: string;
  name: string;
  photoUrl?: string;
}

export interface MemberHistoryItem {
  id: string;
  monthYear: string;
  date: string;
  status: 'Cleared' | 'Partial' | 'Waived' | 'Pending';
  details: string;
  amount: number;
  receiptNumber?: string;
  mode?: PaymentMode;
  totalFee?: number;
  remainingBalance?: number;
  planName?: string;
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
  cloudPhotoUrl?: string;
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
  updatedAt?: string;
  syncedAt?: string;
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
  totalFee?: number;
  mode: PaymentMode;
  subMode?: string;
  planName?: string;
  periodLabel?: string;
  dateGroup: 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'EARLIER';
  dateStr: string;
  time: string;
  status: 'Completed' | 'Pending' | 'Refunded';
  remainingBalance?: number;
  createdAt?: string;
  syncedAt?: string;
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
  totalFee?: number;
  mode: PaymentMode;
  subMode?: string;
  plan: string;
  periodLabel?: string;
  gymName: string;
  location: string;
  remainingDue: number;
}

export interface GymSettings {
  gymName: string;
  location: string;
  gymAddress?: string;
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
  expiredCount: number;
  collectionGrowthPct: number; // Real derived growth %
  outstandingRatePct: number; // Real derived %
}

export interface SyncStatusState {
  isAuthenticated: boolean;
  user?: GoogleAuthUser | null;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt?: string;
  lastError?: string;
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