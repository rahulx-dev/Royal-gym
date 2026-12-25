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
  discount?: number;
  discountExplicit?: boolean;
  joiningDiscount?: number;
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
  dateConfidence?: 'exact' | 'legacy' | 'unknown';
  previousNextDueDate?: string;
  previousLastBilledPeriod?: string;
  isAdvancePayment?: boolean;
  cycleUnitFee?: number;
  settledPriorDue?: number;
  refundedAt?: string;
  refundReason?: string;
  postRefundDue?: number;
}

export interface ReceiptBreakdownLine {
  label: string;
  value: string;
  tone?: 'default' | 'discount' | 'advance' | 'bold' | 'muted';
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
  validityPeriod?: string;
  gymName: string;
  location: string;
  remainingDue: number;
  status?: 'Completed' | 'Pending' | 'Refunded' | 'Waived';
  refundedAt?: string;
  refundReason?: string;
  postRefundDue?: number;
  purposeLabel?: string;
  breakdownLines?: ReceiptBreakdownLine[];
  advanceBalance?: number;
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
  plans: GymPlanConfig[];
}

export interface FinancialStats {
  totalCollected: number;
  thisMonthCollected: number;
  thisWeekCollected: number;
  totalPending: number;
  settlementRatio: number; // 0 to 100
  activeCount: number;
  paidCount: number;
  pendingCount: number;
  expiredCount: number;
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

export interface CelebrationEventState {
  visible: boolean;
  amount?: number;
  memberName: string;
  receiptNumber?: string;
  title?: string;
  subtitle?: string;
}

