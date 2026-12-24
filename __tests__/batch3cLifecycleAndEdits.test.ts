import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

import * as billing from '../src/utils/billing';
import { GymSettings, Member } from '../src/types';

const TEST_SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Bokaro',
  ownerName: 'Admin',
  phone: '9876543210',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: 'Hello {name}, due {amount}',
  plans: [
    { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'p2', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
  ],
};

describe('Batch 3C Reproduction — Lifecycle, Duration/Fee Edits, Absence, Duplicate Phone & Partial/Backdated Join', () => {
  it('H3 + M2: plan duration edit never gifts free months on PAID member, and fee edit reprices multi-cycle arrears & credits partial excess', () => {
    const computeEdit = (billing as Record<string, unknown>).computeMemberEditUpdate as
      | ((
          target: Member,
          updates: {
            fullName: string;
            phone: string;
            plan: string;
            planFee: number;
            planDurationMonths?: number;
            admissionFee?: number;
            discount?: number;
          },
          settings: GymSettings,
          referenceDate?: Date
        ) => Member)
      | undefined;

    expect(typeof computeEdit).toBe('function');

    // H3: Paid 1-month member (nextDueDate 2027-01-14) edited to 3-Month plan must NOT extend to 2027-03-14 free
    const paidMonthlyMember: Member = {
      id: 'M-H3-1',
      fullName: 'Paid Member',
      phone: '9876543210',
      initials: 'PM',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      planDurationMonths: 1,
      totalPaid: 500,
      joinedDate: '14 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      billingStartDate: '2026-12-14',
      nextDueDate: '2027-01-14',
      lastBilledPeriod: 'December 2026',
      history: [],
    };
    const editedDuration = computeEdit!(
      paidMonthlyMember,
      {
        fullName: 'Paid Member',
        phone: '9876543210',
        plan: '3 Months Plan',
        planFee: 1400,
        planDurationMonths: 3,
      },
      TEST_SETTINGS,
      new Date('2026-12-14T10:00:00.000Z')
    );
    expect(editedDuration.nextDueDate).toBe('2027-01-14');
    expect(editedDuration.planDurationMonths).toBe(3);

    // M2 case 1: 3 unpaid cycles (1500 at 500) raised to 600 -> due becomes 1800
    const overdue3: Member = {
      ...paidMonthlyMember,
      status: 'PENDING',
      dueAmount: 1500,
      dueStatusText: 'Due ₹1,500',
      nextDueDate: '2027-01-14',
    };
    const repriced3 = computeEdit!(
      overdue3,
      {
        fullName: 'Paid Member',
        phone: '9876543210',
        plan: '1 Month Plan',
        planFee: 600,
        planDurationMonths: 1,
      },
      TEST_SETTINGS,
      new Date('2026-12-14T10:00:00.000Z')
    );
    expect(repriced3.dueAmount).toBe(1800);

    // M2 case 2: Partial remainder ₹100 on ₹500 (paid ₹400), fee lowered to ₹300 -> ₹100 advanceCredit
    const partialMember: Member = {
      ...paidMonthlyMember,
      status: 'PARTIAL',
      dueAmount: 100,
      dueStatusText: '₹100 remaining',
      totalPaid: 400,
    };
    const reducedFeePartial = computeEdit!(
      partialMember,
      {
        fullName: 'Paid Member',
        phone: '9876543210',
        plan: '1 Month Plan',
        planFee: 300,
        planDurationMonths: 1,
      },
      TEST_SETTINGS,
      new Date('2026-12-14T10:00:00.000Z')
    );
    expect(reducedFeePartial.dueAmount).toBe(0);
    expect(reducedFeePartial.advanceCredit).toBe(100);
    expect(reducedFeePartial.status).toBe('PAID');
  });

  it('H4 + H5: short absence (<7 days) never gifts a free cycle, and toggling absentMonthPolicy off never back-bills absent period', () => {
    const toggleAbsent = (billing as Record<string, unknown>).applyToggleMemberAbsent as
      | ((m: Member, settings: GymSettings, referenceDate?: Date) => Member)
      | undefined;
    expect(typeof toggleAbsent).toBe('function');

    // H4: Absent 13 Dec -> resumed 15 Dec (2 days) spanning due date 14 Dec must preserve 2026-12-14 anchor
    const shortAbsent: Member = {
      id: 'M-H4-SHORT',
      fullName: 'Short Absent',
      phone: '9876543211',
      initials: 'SA',
      status: 'PAID',
      dueAmount: 0,
      dueStatusText: 'Absent (Fee Paused by Policy)',
      plan: '1 Month Plan',
      planFee: 500,
      planDurationMonths: 1,
      totalPaid: 500,
      joinedDate: '14 Nov 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      isAbsent: true,
      absentFrom: '2026-12-13',
      pausedDueAmount: 0,
      billingStartDate: '2026-11-14',
      nextDueDate: '2026-12-14',
      lastBilledPeriod: 'November 2026',
      history: [],
    };
    const resumedShort = toggleAbsent!(
      shortAbsent,
      TEST_SETTINGS,
      new Date('2026-12-15T10:00:00.000Z')
    );
    expect(resumedShort.isAbsent).toBe(false);
    expect(resumedShort.nextDueDate).toBe('2026-12-14');

    // H5: Absent since 01 Jun 2026; owner turns absentMonthPolicy OFF -> recurring billing must NOT back-bill Jun..Dec!
    const longAbsent: Member = {
      ...shortAbsent,
      id: 'M-H5-LONG',
      joinedDate: '01 May 2026',
      billingStartDate: '2026-05-01',
      absentFrom: '2026-06-01',
      nextDueDate: '2026-06-01',
      lastBilledPeriod: 'May 2026',
    };
    const policyOffSettings: GymSettings = { ...TEST_SETTINGS, absentMonthPolicy: false };
    const billedWhilePaused = billing.processRecurringBilling(
      [longAbsent],
      policyOffSettings,
      () => 'RG-H5',
      new Date('2026-12-14T10:00:00.000Z')
    );
    expect(billedWhilePaused.updatedMembers[0].dueAmount).toBe(0);
  });

  it('M5 + M6: duplicate phone finder catches active & archived duplicates and archive undo preserves interim member updates', () => {
    const findDup = (billing as Record<string, unknown>).findDuplicatePhoneMember as
      | ((
          members: Member[],
          phone: string,
          excludeId?: string,
          opts?: { includeArchived?: boolean }
        ) => Member | undefined)
      | undefined;
    const undoArchive = (billing as Record<string, unknown>).applyUndoArchiveMember as
      | ((members: Member[], archivedSnapshot: Member) => Member[])
      | undefined;

    expect(typeof findDup).toBe('function');
    expect(typeof undoArchive).toBe('function');

    const membersList: Member[] = [
      {
        id: 'M-1',
        fullName: 'Member One',
        phone: '9876543210',
        initials: 'MO',
        status: 'PENDING',
        dueAmount: 1000, // updated after archive (e.g. refund)
        dueStatusText: 'Due ₹1,000',
        plan: '1 Month Plan',
        planFee: 500,
        totalPaid: 0,
        joinedDate: '01 Dec 2026',
        admissionFee: 0,
        admissionStatus: 'Paid',
        isArchived: true,
        history: [],
      },
      {
        id: 'M-2',
        fullName: 'Member Two',
        phone: '9876500000',
        initials: 'MT',
        status: 'PAID',
        dueAmount: 0,
        dueStatusText: 'Fees Cleared',
        plan: '1 Month Plan',
        planFee: 500,
        totalPaid: 500,
        joinedDate: '01 Dec 2026',
        admissionFee: 0,
        admissionStatus: 'Paid',
        history: [],
      },
    ];

    expect(findDup!(membersList, '+91 9876500000', 'M-1')?.id).toBe('M-2');
    expect(findDup!(membersList, '+91 9876500000', 'M-2')).toBeUndefined();
    expect(findDup!(membersList, '9876543210', undefined, { includeArchived: true })?.id).toBe('M-1');

    // M6: snapshot before refund had dueAmount: 500; live member has dueAmount: 1000 after interim refund
    const staleSnapshot: Member = { ...membersList[0], dueAmount: 500, isArchived: false };
    const restoredList = undoArchive!(membersList, staleSnapshot);
    expect(restoredList[0].isArchived).toBe(false);
    expect(restoredList[0].dueAmount).toBe(1000);
  });

  it('H7 + H8: supports backdated offline-paid join without false arrears via computeInitialJoinSchedule', () => {
    const computeJoin = (billing as Record<string, unknown>).computeInitialJoinSchedule as
      | ((params: {
          effectiveJoinIso: string;
          durationMonths: number;
          dueDatePolicy: string;
          preferredDay: number;
          paidUpToToday?: boolean;
          referenceDate?: Date;
        }) => { nextDueDate: string; lastBilledPeriod: string; skipBackdateAccrual: boolean })
      | undefined;

    expect(typeof computeJoin).toBe('function');

    const ref = new Date('2026-12-14T10:00:00.000Z');
    const backdatedPaidUp = computeJoin!({
      effectiveJoinIso: '2026-09-05',
      durationMonths: 1,
      dueDatePolicy: 'Same day as joining date',
      preferredDay: 5,
      paidUpToToday: true,
      referenceDate: ref,
    });

    // Paid on 14 Dec for a backdated joining date: the paid month runs a full cycle from payment day.
    expect(backdatedPaidUp.nextDueDate).toBe('2027-01-14');
    expect(backdatedPaidUp.skipBackdateAccrual).toBe(true);
  });
});
