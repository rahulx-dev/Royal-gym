import { describe, it, expect } from 'vitest';
import { calculateFinancialStats } from '../src/utils/stats';
import { Member, PaymentTransaction } from '../src/types';

describe('Financial & Member Stats — stats.ts', () => {
  it('calculates totalCollected, activeCount, and pending totals correctly', () => {
    const mockMembers: Member[] = [
      {
        id: 'M-101',
        fullName: 'Member 1',
        phone: '111',
        initials: 'M1',
        status: 'PAID',
        dueAmount: 0,
        dueStatusText: 'Fees Cleared',
        plan: '1 Month Plan',
        planFee: 500,
        totalPaid: 500,
        joinedDate: '01 Feb 2026',
        admissionFee: 800,
        admissionStatus: 'Paid',
        nextDueDate: '2026-03-01',
        history: [],
      },
      {
        id: 'M-102',
        fullName: 'Member 2',
        phone: '222',
        initials: 'M2',
        status: 'PENDING',
        dueAmount: 500,
        dueStatusText: 'Due ₹500',
        plan: '1 Month Plan',
        planFee: 500,
        totalPaid: 0,
        joinedDate: '01 Feb 2026',
        admissionFee: 800,
        admissionStatus: 'Pending',
        nextDueDate: '2026-02-01',
        history: [],
      },
    ];

    const mockPayments: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-2026-1001',
        memberId: 'M-101',
        memberName: 'Member 1',
        memberPhone: '111',
        memberInitials: 'M1',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '01 Feb 2026',
        time: '10:00 AM',
        status: 'Completed',
        createdAt: '2026-02-01T10:00:00.000Z',
      },
    ];

    const refDate = new Date('2026-02-15T12:00:00.000Z');
    const stats = calculateFinancialStats(mockMembers, mockPayments, refDate);

    expect(stats.activeCount).toBe(2);
    expect(stats.paidCount).toBe(1);
    expect(stats.pendingCount).toBe(1);
    expect(stats.totalCollected).toBe(500);
    expect(stats.thisMonthCollected).toBe(500);
    expect(stats.totalPending).toBe(500);
    // Monthly target = 500 collected + 500 pending = 1000 -> 50% settlement ratio
    expect(stats.settlementRatio).toBe(50);
  });

  it('includes active arrears in currentMonthPending even when recurring billing advanced nextDueDate to the next month', () => {
    const mockMembers: Member[] = [
      {
        id: 'M-101',
        fullName: 'Rolled Over Member',
        phone: '111',
        initials: 'RO',
        status: 'PENDING',
        dueAmount: 500,
        dueStatusText: 'Due ₹500',
        plan: '1 Month Plan',
        planFee: 500,
        totalPaid: 0,
        joinedDate: '01 Feb 2026',
        billingStartDate: '2026-02-01',
        admissionFee: 0,
        admissionStatus: 'Paid',
        // nextDueDate already stepped into March:
        nextDueDate: '2026-03-01',
        history: [],
      },
    ];

    const mockPayments: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-2026-1001',
        memberId: 'M-102',
        memberName: 'Other Member',
        memberPhone: '222',
        memberInitials: 'OM',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '01 Feb 2026',
        time: '10:00 AM',
        status: 'Completed',
        createdAt: '2026-02-01T10:00:00.000Z',
      },
    ];

    const refDate = new Date('2026-02-15T12:00:00.000Z');
    const stats = calculateFinancialStats(mockMembers, mockPayments, refDate);

    // Dues must not be excluded from target: 500 collected + 500 pending = 1000 target -> 50%
    expect(stats.totalPending).toBe(500);
    expect(stats.settlementRatio).toBe(50);
  });

  it('excludes archived members from active member statistics', () => {
    const mockMembers: Member[] = [
      {
        id: 'M-101',
        fullName: 'Archived Member',
        phone: '111',
        initials: 'AM',
        status: 'PAID',
        dueAmount: 0,
        dueStatusText: 'Archived',
        plan: '1 Month Plan',
        planFee: 500,
        totalPaid: 500,
        joinedDate: '01 Jan 2026',
        admissionFee: 800,
        admissionStatus: 'Paid',
        isArchived: true,
        history: [],
      },
    ];

    const stats = calculateFinancialStats(mockMembers, []);
    expect(stats.activeCount).toBe(0);
    expect(stats.totalPending).toBe(0);
  });

  it('excludes Refunded transactions from total and monthly collections', () => {
    const mockMembers: Member[] = [
      {
        id: 'M-101',
        fullName: 'Active Member',
        phone: '111',
        initials: 'AM',
        status: 'PAID',
        dueAmount: 0,
        dueStatusText: 'Fees Cleared',
        plan: '1 Month Plan',
        planFee: 500,
        totalPaid: 500,
        joinedDate: '01 Feb 2026',
        admissionFee: 0,
        admissionStatus: 'Paid',
        history: [],
      },
    ];

    const mockPayments: PaymentTransaction[] = [
      {
        id: 'TXN-1',
        receiptNumber: 'RG-2026-1001',
        memberId: 'M-101',
        memberName: 'Active Member',
        memberPhone: '111',
        memberInitials: 'AM',
        amount: 500,
        mode: 'UPI',
        dateGroup: 'TODAY',
        dateStr: '01 Feb 2026',
        time: '10:00 AM',
        status: 'Completed',
        createdAt: '2026-02-01T10:00:00.000Z',
      },
      {
        id: 'TXN-2',
        receiptNumber: 'RG-2026-1002',
        memberId: 'M-101',
        memberName: 'Active Member',
        memberPhone: '111',
        memberInitials: 'AM',
        amount: 500,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '02 Feb 2026',
        time: '11:00 AM',
        status: 'Refunded', // Cancelled transaction
        createdAt: '2026-02-02T11:00:00.000Z',
      },
    ];

    const refDate = new Date('2026-02-15T12:00:00.000Z');
    const stats = calculateFinancialStats(mockMembers, mockPayments, refDate);

    // Only TXN-1 (Completed, 500) must count; TXN-2 (Refunded, 500) must be excluded!
    expect(stats.totalCollected).toBe(500);
    expect(stats.thisMonthCollected).toBe(500);
  });

  it('calculates thisWeekCollected within the current calendar week', () => {
    // 2026-02-15 is Sunday. The week started Monday 2026-02-09.
    const refDate = new Date('2026-02-15T12:00:00.000Z');

    const mockPayments: PaymentTransaction[] = [
      {
        id: 'TXN-EARLIER-WEEK',
        receiptNumber: 'RG-2026-1001',
        memberId: 'M-101',
        memberName: 'Member A',
        memberPhone: '111',
        memberInitials: 'MA',
        amount: 300,
        mode: 'UPI',
        dateGroup: 'EARLIER',
        dateStr: '02 Feb 2026', // Prior week
        time: '10:00 AM',
        status: 'Completed',
        createdAt: '2026-02-02T10:00:00.000Z',
      },
      {
        id: 'TXN-THIS-WEEK',
        receiptNumber: 'RG-2026-1002',
        memberId: 'M-102',
        memberName: 'Member B',
        memberPhone: '222',
        memberInitials: 'MB',
        amount: 700,
        mode: 'CASH',
        dateGroup: 'TODAY',
        dateStr: '11 Feb 2026', // Inside this week (Wednesday)
        time: '11:00 AM',
        status: 'Completed',
        createdAt: '2026-02-11T11:00:00.000Z',
      },
    ];

    const stats = calculateFinancialStats([], mockPayments, refDate);
    expect(stats.thisMonthCollected).toBe(1000);
    expect(stats.thisWeekCollected).toBe(700);
  });
});
