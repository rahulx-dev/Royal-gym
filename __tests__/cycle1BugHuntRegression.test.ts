import { describe, it, expect } from 'vitest';
import {
  processRecurringBilling,
  resolveAdmissionStatus,
  computeMemberDueStatus,
} from '../src/utils/billing';
import { migrateToV3 } from '../src/utils/migrations';
import { GymSettings, Member, PaymentTransaction } from '../src/types';

const baseSettings: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Bokaro',
  ownerName: 'Admin',
  phone: '8804427644',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: false,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: '',
  plans: [
    { id: 'plan_1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'plan_2', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
    { id: 'plan_3', name: '12 Months Plan', durationMonths: 12, fee: 5000 },
  ],
};

describe('Cycle 1 Bug Hunt Reproduction', () => {
  it('Bug 1A: auto-heals legacy polluted initial discount (500 + 300 - 300 = 500) and ₹200 accrued due back to ₹500 on migrateToV3', () => {
    const legacyMember: Member = {
      id: 'M-278',
      fullName: 'Sample Member 1',
      phone: '9876543210',
      initials: 'SK',
      status: 'PENDING',
      dueAmount: 200,
      dueStatusText: 'Due ₹200',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500,
      joinedDate: '10 Nov 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      discount: 300, // polluted from old AddMember initial waiver
      billingStartDate: '2026-11-10',
      nextDueDate: '2027-01-10',
      planDurationMonths: 1,
      lastBilledPeriod: 'December 2026',
      history: [
        {
          id: 'H-ACCRUE-1-M-278',
          monthYear: 'December 2026',
          date: '10 Dec 2026',
          status: 'Pending',
          details: '10 Dec • Plan Fee Accrued for December 2026 (₹200)',
          amount: 0,
          totalFee: 200,
          remainingBalance: 200,
          mode: 'UPI',
          planName: '1 Month Plan',
        },
        {
          id: 'HIS-INIT-1',
          monthYear: 'November 2026',
          date: '24 Nov 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 500,
          receiptNumber: 'RG-2026-1182',
          mode: 'UPI',
          totalFee: 500,
          remainingBalance: 0,
          planName: '1 Month Plan',
        },
      ],
    };

    const legacyPayments: PaymentTransaction[] = [
      {
        id: 'TXN-INIT-1',
        receiptNumber: 'RG-2026-1182',
        memberId: 'M-278',
        memberName: 'Sample Member 1',
        memberPhone: '9876543210',
        memberInitials: 'SK',
        amount: 500,
        totalFee: 500,
        mode: 'UPI',
        planName: '1 Month Plan',
        periodLabel: 'Nov 2026',
        dateGroup: 'TODAY',
        dateStr: '24 Nov 2026',
        time: '10:00 AM',
        status: 'Completed',
        remainingBalance: 0,
      },
    ];

    const migrated = migrateToV3({
      version: '3.0',
      members: [legacyMember],
      payments: legacyPayments,
      settings: baseSettings,
    });

    const healed = migrated.members[0];
    expect(healed.discount).toBeUndefined();
    expect(healed.dueAmount).toBe(500);
    expect(healed.dueStatusText).toBe('Due ₹500');
    expect(healed.history[0].totalFee).toBe(500);
    expect(healed.history[0].remainingBalance).toBe(500);
    expect(healed.history[0].details).toContain('₹500');
  });

  it('Bug 1B: auto-heals legacy discount === planFee (500) + bogus ₹0 TXN-ADV auto-renewal (M-248)', () => {
    const legacyMember: Member = {
      id: 'M-248',
      fullName: 'Sample Member 2',
      phone: '7488011532',
      initials: 'VK',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 300,
      joinedDate: '11 Nov 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      discount: 500,
      billingStartDate: '2026-11-11',
      nextDueDate: '2027-01-11',
      planDurationMonths: 1,
      lastBilledPeriod: 'December 2026',
      history: [
        {
          id: 'H-ADV-1-M-248',
          monthYear: 'December 2026',
          date: '11 Dec 2026',
          status: 'Cleared',
          details: '11 Dec • Auto-Renewal via Advance Credit (₹0)',
          amount: 0,
          totalFee: 0,
          remainingBalance: 0,
          mode: 'UPI',
          planName: '1 Month Plan',
          receiptNumber: 'RG-2026-1265',
        },
        {
          id: 'HIS-INIT-248',
          monthYear: 'November 2026',
          date: '11 Nov 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 300,
          totalFee: 300,
          remainingBalance: 0,
          mode: 'UPI',
          planName: '1 Month Plan',
          receiptNumber: 'RG-2026-1148',
        },
      ],
    };

    const legacyPayments: PaymentTransaction[] = [
      {
        id: 'TXN-ADV-1-M-248',
        receiptNumber: 'RG-2026-1265',
        memberId: 'M-248',
        memberName: 'Sample Member 2',
        memberPhone: '7488011532',
        memberInitials: 'VK',
        amount: 0,
        totalFee: 0,
        mode: 'UPI',
        subMode: 'Advance Credit',
        planName: '1 Month Plan',
        periodLabel: 'Dec 2026',
        dateGroup: 'TODAY',
        dateStr: '11 Dec 2026',
        time: '6:02 AM',
        status: 'Completed',
        remainingBalance: 0,
        previousNextDueDate: '2026-12-11',
        previousLastBilledPeriod: 'November 2026',
      },
      {
        id: 'TXN-INIT-248',
        receiptNumber: 'RG-2026-1148',
        memberId: 'M-248',
        memberName: 'Sample Member 2',
        memberPhone: '7488011532',
        memberInitials: 'VK',
        amount: 300,
        totalFee: 300,
        mode: 'UPI',
        planName: '1 Month Plan',
        periodLabel: 'Nov 2026',
        dateGroup: 'TODAY',
        dateStr: '11 Nov 2026',
        time: '7:23 AM',
        status: 'Completed',
        remainingBalance: 0,
      },
    ];

    const migrated = migrateToV3({
      version: '3.0',
      members: [legacyMember],
      payments: legacyPayments,
      settings: baseSettings,
    });

    const healed = migrated.members[0];
    expect(healed.discount).toBeUndefined();
    expect(healed.nextDueDate).toBe('2026-12-11');
    expect(healed.lastBilledPeriod).toBe('November 2026');
    expect(migrated.payments.some((p) => p.subMode === 'Advance Credit' && p.amount === 0)).toBe(false);
    expect(healed.history.some((h) => h.id === 'H-ADV-1-M-248')).toBe(false);
  });

  it('Bug 1C: auto-heals polluted ₹200-due overpayment extra cycle + ₹100 advanceCredit (M-247)', () => {
    const legacyMember: Member = {
      id: 'M-247',
      fullName: 'Sample Member 3',
      phone: '9876543211',
      initials: 'SG',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Advance: ₹100',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 1000,
      joinedDate: '11 Nov 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      discount: 300,
      advanceCredit: 100,
      billingStartDate: '2026-11-11',
      nextDueDate: '2027-02-11',
      planDurationMonths: 1,
      lastBilledPeriod: 'December 2026',
      history: [
        {
          id: 'HIS-DEC-247',
          monthYear: 'December 2026',
          date: '11 Dec 2026',
          status: 'Cleared',
          details: '1 Month Plan fee settled',
          amount: 500,
          receiptNumber: 'RG-2026-1270',
          mode: 'UPI',
          totalFee: 200,
          remainingBalance: 0,
          planName: '1 Month Plan',
        },
        {
          id: 'HIS-INIT-247',
          monthYear: 'November 2026',
          date: '11 Nov 2026',
          status: 'Cleared',
          details: 'Initial payment (1 Month Plan + Admission)',
          amount: 500,
          receiptNumber: 'RG-2026-1147',
          mode: 'UPI',
          totalFee: 500,
          remainingBalance: 0,
          planName: '1 Month Plan',
        },
      ],
    };

    const legacyPayments: PaymentTransaction[] = [
      {
        id: 'TXN-DEC-247',
        receiptNumber: 'RG-2026-1270',
        memberId: 'M-247',
        memberName: 'Sample Member 3',
        memberPhone: '9876543211',
        memberInitials: 'SG',
        amount: 500,
        totalFee: 200,
        mode: 'UPI',
        planName: '1 Month Plan',
        periodLabel: 'Dec 2026',
        dateGroup: 'TODAY',
        dateStr: '11 Dec 2026',
        time: '6:10 AM',
        status: 'Completed',
        remainingBalance: 0,
      },
      {
        id: 'TXN-INIT-247',
        receiptNumber: 'RG-2026-1147',
        memberId: 'M-247',
        memberName: 'Sample Member 3',
        memberPhone: '9876543211',
        memberInitials: 'SG',
        amount: 500,
        totalFee: 500,
        mode: 'UPI',
        planName: '1 Month Plan',
        periodLabel: 'Nov 2026',
        dateGroup: 'TODAY',
        dateStr: '11 Nov 2026',
        time: '7:10 AM',
        status: 'Completed',
        remainingBalance: 0,
      },
    ];

    const migrated = migrateToV3({
      version: '3.0',
      members: [legacyMember],
      payments: legacyPayments,
      settings: baseSettings,
    });

    const healed = migrated.members[0];
    expect(healed.discount).toBeUndefined();
    expect(healed.advanceCredit).toBeUndefined();
    expect(healed.nextDueDate).toBe('2027-01-11');
    expect(healed.dueStatusText).toBe('Fees Cleared');
    expect(migrated.payments[0].totalFee).toBe(500);
  });

  it('Bug 2: processRecurringBilling does NOT emit ₹0 Advance Credit transactions when planFee - discount === 0', () => {
    const m: Member = {
      id: 'M-FREE',
      fullName: 'Free Plan Member',
      phone: '9876543210',
      initials: 'FP',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      discount: 500,
      totalPaid: 300,
      joinedDate: '01 Nov 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      billingStartDate: '2026-11-01',
      nextDueDate: '2026-12-01',
      planDurationMonths: 1,
      lastBilledPeriod: 'November 2026',
      history: [],
    };

    const { newTransactions, updatedMembers } = processRecurringBilling(
      [m],
      baseSettings,
      () => 'RG-2026-9999',
      new Date('2026-12-10T10:00:00')
    );

    expect(newTransactions.length).toBe(0);
    expect(updatedMembers[0].nextDueDate).toBe('2027-01-01');
  });

  it('Bug 3: repairs corrupted PARTIAL status when dueAmount equals full unpaid plan fee (M-204)', () => {
    const legacyMember: Member = {
      id: 'M-204',
      fullName: 'Sample Member 4',
      phone: '6204706540',
      initials: 'RR',
      status: 'PARTIAL',
      dueAmount: 500,
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 700,
      joinedDate: '23 Oct 2026',
      admissionFee: 300,
      admissionStatus: 'Paid',
      billingStartDate: '2026-11-23',
      nextDueDate: '2026-12-23',
      planDurationMonths: 1,
      lastBilledPeriod: 'November 2026',
      history: [],
    };

    const migrated = migrateToV3({
      version: '3.0',
      members: [legacyMember],
      payments: [],
      settings: baseSettings,
    });

    expect(migrated.members[0].status).toBe('PENDING');
    const live = computeMemberDueStatus(
      migrated.members[0],
      baseSettings,
      new Date('2026-12-11T10:00:00')
    );
    expect(live.status).toBe('PENDING');
    expect(live.dueStatusText).toBe('Due in 12 days');
  });

  it('Bug 4: resolveAdmissionStatus marks Paid when remainingDue is 0 even if joining discount lowered totalInitialDue below admissionFee', () => {
    const status = resolveAdmissionStatus({
      currentStatus: 'Pending',
      admissionFee: 300,
      totalPaid: 200, // e.g., plan 500 + adm 300 - discount 600 = 200 net, fully paid
      remainingDue: 0,
      netPlanFee: 500,
      joiningDiscount: 600,
      planFee: 500,
    });
    expect(status).toBe('Paid');
  });
});
