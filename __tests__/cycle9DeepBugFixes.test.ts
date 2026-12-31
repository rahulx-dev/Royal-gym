import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  applyRefundToMember,
  buildReceiptFromHistoryItem,
  computeMemberDueStatus,
  computeMemberEditUpdate,
  isMemberBillingPaused,
  processRecurringBilling,
  resolveAdmissionStatus,
} from '../src/utils/billing';
import { computeDueMembersForStatementMonth } from '../src/utils/stats';
import { migrateToV3 } from '../src/utils/migrations';
import {
  isValidIndianPhone,
  sanitizeAvatarUri,
} from '../src/utils/format';
import { GymSettings, Member, PaymentTransaction } from '../src/types';

const TEST_SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Chandankiyari, Bokaro',
  gymAddress: 'Chandankiyari, Bokaro',
  ownerName: 'Owner',
  phone: '9876543210',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: '',
  plans: [
    { id: 'plan_1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'plan_2', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
    { id: 'plan_3', name: '12 Months Plan', durationMonths: 12, fee: 5000 },
  ],
};

const readSrc = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf8');

const makeMember = (overrides: Partial<Member> = {}): Member => ({
  id: 'M-C9',
  fullName: 'Cycle Nine Member',
  phone: '9876543210',
  initials: 'CN',
  status: 'PAID',
  dueAmount: 0,
  dueStatusText: 'Fees Cleared',
  plan: '1 Month Plan',
  planFee: 500,
  planDurationMonths: 1,
  totalPaid: 800,
  joinedDate: '01 Oct 2026',
  billingStartDate: '2026-10-01',
  nextDueDate: '2026-11-01',
  admissionFee: 300,
  admissionStatus: 'Paid',
  history: [],
  ...overrides,
});

describe('Cycle 9 — Deep bug fixes across billing, migrations, storage & UI', () => {
  it('refunding a post-accrual due settlement (or legacy partial) restores due without phantom advanceCredit', () => {
    const settledTxn: PaymentTransaction = {
      id: 'TXN-POST-ACCRUAL',
      receiptNumber: 'RG-2026-9001',
      memberId: 'M-C9',
      memberName: 'Cycle Nine Member',
      memberPhone: '9876543210',
      memberInitials: 'CN',
      dateStr: '10 Dec 2026',
      time: '10:00 AM',
      amount: 500,
      totalFee: 500,
      remainingBalance: 0,
      mode: 'UPI',
      dateGroup: 'TODAY',
      status: 'Completed',
      previousNextDueDate: '2027-01-01',
      previousLastBilledPeriod: 'December 2026',
      isAdvancePayment: false,
      createdAt: '2026-12-10T10:00:00.000Z',
    };

    const memberAfterSettlement = makeMember({
      totalPaid: 1300,
      dueAmount: 0,
      nextDueDate: '2027-01-01',
      lastBilledPeriod: 'December 2026',
      history: [
        {
          id: 'HIS-SETTLE-1',
          monthYear: 'December 2026',
          date: '10 Dec 2026',
          status: 'Cleared',
          details: 'Monthly Fee Settled (UPI)',
          amount: 500,
          totalFee: 500,
          remainingBalance: 0,
          receiptNumber: 'RG-2026-9001',
          mode: 'UPI',
        },
      ],
    });

    const refunded = applyRefundToMember(
      memberAfterSettlement,
      settledTxn,
      'Wrong entry',
      TEST_SETTINGS,
      new Date('2026-12-10T11:00:00.000Z')
    );

    expect(refunded.dueAmount).toBe(500);
    expect(refunded.advanceCredit).toBeUndefined();
    expect(refunded.nextDueDate).toBe('2027-01-01');
    expect(refunded.status).toBe('PENDING');

    // Legacy due-settlement without `isAdvancePayment` flag (details contain "Partial Payment")
    const legacyPartialTxn: PaymentTransaction = {
      id: 'TXN-LEG-PARTIAL',
      receiptNumber: 'RG-2026-9002',
      memberId: 'M-C9',
      memberName: 'Cycle Nine Member',
      memberPhone: '9876543210',
      memberInitials: 'CN',
      dateStr: '10 Dec 2026',
      time: '10:00 AM',
      amount: 200,
      totalFee: 500,
      remainingBalance: 300,
      mode: 'CASH',
      dateGroup: 'TODAY',
      status: 'Completed',
      previousNextDueDate: '2027-01-01',
      createdAt: '2026-12-10T10:00:00.000Z',
    };
    const memberAfterPartial = makeMember({
      totalPaid: 1000,
      dueAmount: 300,
      status: 'PARTIAL',
      nextDueDate: '2027-01-01',
      history: [
        {
          id: 'HIS-PART-1',
          monthYear: 'December 2026',
          date: '10 Dec 2026',
          status: 'Partial',
          details: 'Partial Payment',
          amount: 200,
          totalFee: 500,
          remainingBalance: 300,
          receiptNumber: 'RG-2026-9002',
          mode: 'CASH',
        },
      ],
    });

    const partialRefunded = applyRefundToMember(
      memberAfterPartial,
      legacyPartialTxn,
      'Cash reversal',
      TEST_SETTINGS,
      new Date('2026-12-10T12:00:00.000Z')
    );
    expect(partialRefunded.dueAmount).toBe(500);
    expect(partialRefunded.advanceCredit).toBeUndefined();
    expect(partialRefunded.nextDueDate).toBe('2027-01-01');
  });

  it('catch-up accrual stamps lastProcessedPeriod so mid-month cycle later in same wall month is still billed', () => {
    const midMonthMember = makeMember({
      joinedDate: '15 Sep 2026',
      billingStartDate: '2026-09-15',
      nextDueDate: '2026-10-15',
      lastBilledPeriod: 'September 2026',
      dueAmount: 0,
    });

    // Run on 10 Dec 2026: Oct 15 and Nov 15 have elapsed, Dec 15 has NOT yet elapsed.
    const dec10 = new Date(2026, 11, 10, 10, 0, 0);
    const firstPass = processRecurringBilling(
      [midMonthMember],
      TEST_SETTINGS,
      () => 'RG-ACC-1',
      dec10
    );
    const mAfterDec10 = firstPass.updatedMembers[0];
    expect(mAfterDec10.dueAmount).toBe(1000);
    expect(mAfterDec10.nextDueDate).toBe('2026-12-15');
    expect(mAfterDec10.lastBilledPeriod).toBe('November 2026');

    // Run again on 16 Dec 2026: Dec 15 cycle has now arrived and must accrue cleanly.
    const dec16 = new Date(2026, 11, 16, 10, 0, 0);
    const secondPass = processRecurringBilling(
      [mAfterDec10],
      TEST_SETTINGS,
      () => 'RG-ACC-2',
      dec16
    );
    expect(secondPass.updatedMembers[0].dueAmount).toBe(1500);
    expect(secondPass.updatedMembers[0].nextDueDate).toBe('2027-01-15');
  });

  it('buildReceiptFromHistoryItem preserves original paid amount on refunded history rows', () => {
    const member = makeMember();
    const receipt = buildReceiptFromHistoryItem({
      item: {
        id: 'HIS-REF-ORIG',
        monthYear: 'December 2026',
        date: '10 Dec 2026',
        status: 'Pending',
        details: 'Monthly Fee Settled (REFUNDED)',
        amount: 500,
        totalFee: 500,
        remainingBalance: 500,
        receiptNumber: 'RG-2026-1234',
        mode: 'UPI',
      },
      member,
      settings: TEST_SETTINGS,
      payments: [],
    });
    expect(receipt.amount).toBe(500);
    expect(receipt.status).toBe('Refunded');
  });

  it('resolveAdmissionStatus respects joiningDiscount excess over plan fee', () => {
    // 500 plan + 300 admission = 800; 650 discount leaves 150 effective admission charge.
    expect(
      resolveAdmissionStatus({
        currentStatus: 'Paid',
        admissionFee: 300,
        totalPaid: 150,
        remainingDue: 0,
        netPlanFee: 500,
        joiningDiscount: 650,
        planFee: 500,
      })
    ).toBe('Paid');

    expect(
      resolveAdmissionStatus({
        currentStatus: 'Paid',
        admissionFee: 300,
        totalPaid: 100,
        remainingDue: 50,
        netPlanFee: 500,
        joiningDiscount: 650,
        planFee: 500,
      })
    ).toBe('Pending');
  });

  it('computeMemberEditUpdate guards NaN/negative inputs, handles paid-to-3M plan switch & admission increase', () => {
    const paidMember = makeMember({
      dueAmount: 0,
      admissionFee: 0,
      admissionStatus: 'Paid',
      totalPaid: 500,
    });

    // Adding an admission fee to a Paid member makes that increase payable
    const withAdmIncrease = computeMemberEditUpdate(
      paidMember,
      {
        fullName: 'Cycle Nine Member',
        phone: '9876543210',
        plan: '3 Months Plan',
        planFee: 1400,
        admissionFee: 300,
        discount: 0,
      },
      TEST_SETTINGS,
      new Date('2026-12-14T10:00:00.000Z')
    );
    expect(withAdmIncrease.planDurationMonths).toBe(3);
    expect(withAdmIncrease.dueAmount).toBe(300);
    expect(withAdmIncrease.admissionStatus).toBe('Pending');

    // NaN/negative edits never corrupt numeric state
    const nanGuarded = computeMemberEditUpdate(
      paidMember,
      {
        fullName: 'Cycle Nine Member',
        phone: '9876543210',
        plan: '1 Month Plan',
        planFee: Number.NaN,
        admissionFee: -100,
        discount: Number.NaN,
      },
      TEST_SETTINGS,
      new Date('2026-12-14T10:00:00.000Z')
    );
    expect(Number.isFinite(nanGuarded.dueAmount)).toBe(true);
    expect(nanGuarded.dueAmount).toBe(0);
    expect(nanGuarded.admissionFee).toBe(0);

    // Reducing monthly fee below existing partial payment converts excess into advanceCredit
    const partialMember = makeMember({
      status: 'PARTIAL',
      dueAmount: 100,
      totalPaid: 400,
      planFee: 500,
      admissionFee: 0,
      admissionStatus: 'Paid',
    });
    const lowered = computeMemberEditUpdate(
      partialMember,
      {
        fullName: 'Cycle Nine Member',
        phone: '9876543210',
        plan: '1 Month Plan',
        planFee: 300,
        admissionFee: 0,
        discount: 0,
      },
      TEST_SETTINGS,
      new Date('2026-12-14T10:00:00.000Z')
    );
    expect(lowered.dueAmount).toBe(0);
    expect(lowered.advanceCredit).toBe(100);
  });

  it('isMemberBillingPaused consistently handles absentFrom + global absentMonthPolicy toggle', () => {
    const memberWithAbsentFrom = makeMember({ isAbsent: true, absentFrom: '2026-10-05' });
    const memberWithoutAbsentFrom = makeMember({ isAbsent: true, absentFrom: undefined });

    expect(isMemberBillingPaused(memberWithAbsentFrom, false)).toBe(true);
    expect(isMemberBillingPaused(memberWithoutAbsentFrom, false)).toBe(false);
    expect(isMemberBillingPaused(memberWithoutAbsentFrom, true)).toBe(true);

    expect(
      computeMemberDueStatus(memberWithAbsentFrom, { ...TEST_SETTINGS, absentMonthPolicy: false }).dueStatusText
    ).toBe('Absent (Fee Paused by Policy)');
  });

  it('computeDueMembersForStatementMonth catches mixed history and future-stepped due members', () => {
    const decTarget = new Date(2026, 11, 1);
    const mixedHistoryMember = makeMember({
      id: 'M-MIXED',
      joinedDate: '01 Oct 2026',
      billingStartDate: '2026-10-01',
      nextDueDate: '2027-01-01', // already stepped past December
      dueAmount: 500,
      history: [
        {
          id: 'H-DEC-PEND',
          monthYear: 'December 2026',
          date: '01 Dec 2026',
          status: 'Pending',
          details: 'Monthly Fee Due (December 2026)',
          amount: 0,
          totalFee: 500,
          remainingBalance: 500,
        },
        {
          id: 'H-DEC-OLD-CLEAR',
          monthYear: 'December 2026',
          date: '01 Dec 2026',
          status: 'Cleared',
          details: 'Adjusted earlier entry',
          amount: 500,
        },
      ],
    });

    const pastDueRows = computeDueMembersForStatementMonth({
      members: [mixedHistoryMember],
      paidByMemberMap: new Map(),
      isCurrentMonth: false,
      targetDate: decTarget,
      displayMonthString: 'December 2026',
      absentMonthPolicy: true,
    });
    expect(pastDueRows).toHaveLength(1);
    expect(pastDueRows[0].id).toBe('M-MIXED');
  });

  it('migrateToV3 preserves v1 m.name, freezes Today/Yesterday txns, keeps missing dateStr unknown, normalizes mode', () => {
    const migrated = migrateToV3({
      members: [
        {
          id: 'V1-M1',
          name: 'Legacy Name Only',
          plan: '1 Month Plan',
        },
      ],
      payments: [
        {
          id: 'P-TODAY',
          memberId: 'V1-M1',
          dateStr: 'Today',
          mode: 'Cash',
          amount: 500,
        },
        {
          id: 'P-NODATE',
          memberId: 'V1-M1',
          dateStr: '',
          mode: 'upi',
          amount: 500,
        },
      ],
    });

    expect(migrated.members[0].fullName).toBe('Legacy Name Only');
    expect(migrated.payments[0].dateStr).not.toBe('Today');
    expect(migrated.payments[0].createdAt).toBeTruthy();
    expect(migrated.payments[0].mode).toBe('CASH');
    expect(migrated.payments[1].dateStr).toBe('');
    expect(migrated.payments[1].mode).toBe('UPI');
  });

  it('rejects punctuation-only phone strings and decoded %2e%2e path traversal in avatar URIs', () => {
    expect(isValidIndianPhone('---')).toBe(false);
    expect(isValidIndianPhone('+++')).toBe(false);
    expect(isValidIndianPhone('+91 9876543210')).toBe(true);

    expect(sanitizeAvatarUri('file:///var/mobile/%2e%2e/Secrets.plist')).toBeUndefined();
    expect(sanitizeAvatarUri('file:///data/user/0/app/files/avatars/a.jpg')).toBe(
      'file:///data/user/0/app/files/avatars/a.jpg'
    );
  });

  it('verifies Wave 2 UI, validation, durability and deferred share cleanup wiring', () => {
    const gymContextSrc = readSrc('context/GymContext.tsx');
    const settingsSrc = readSrc('app/(tabs)/settings.tsx');
    const datePickerSrc = readSrc('components/DatePickerSheet.tsx');
    const detailSrc = readSrc('app/member/[id].tsx');
    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    const firstRunSrc = readSrc('components/FirstRunSetupModal.tsx');
    const waSrc = readSrc('components/WhatsAppReminderModal.tsx');
    const pdfSrc = readSrc('services/pdfService.ts');

    // Storage safety: overflow flag tracked and durable write awaited before mutating state on restore
    expect(gymContextSrc).toContain('STORAGE_KEY_DATABASE_OVERFLOW');
    expect(gymContextSrc).toContain('await enqueueEnvelopeWrite(envelope, true, true);');
    // Settings draft state, SAF cleanup, and deferred sharing cache deletion
    expect(settingsSrc).toContain('durationDraft?: string');
    expect(settingsSrc).toContain('scheduleDeferredCacheDelete');
    expect(settingsSrc).toContain('exportReportInFlightRef');
    expect(settingsSrc).toContain('!result.assets || result.assets.length === 0');
    // DatePicker rejects incomplete manual entry instead of silently using stale date
    expect(datePickerSrc).toContain("setManualError('Enter complete date as DD/MM/YYYY.')");
    // Member detail handles duplicate phone on unarchive and queues receipt modal after closing
    expect(detailSrc).toContain('if (!await unarchiveMember(member.id)) return;');
    expect(detailSrc).toContain('modalQueueTimerRef.current');
    // Payments screen caps forward month arrow & fixes 100.0% settled ratio
    expect(paymentsSrc).toContain('disabled={selectedMonthOffset >= 0}');
    expect(paymentsSrc).toContain("totalOutstandingDues <= 0 ? '100.0' : '0.0'");
    expect(paymentsSrc).toContain('Boolean(selectedTxn.isAdvancePayment)');
    // PDF & receipts defer cleanup so Android share chooser keeps readable URI
    expect(pdfSrc).toContain('scheduleTempFileCleanup');
    expect(firstRunSrc.indexOf("playTaptic('success')")).toBeGreaterThan(
      firstRunSrc.indexOf('Invalid Mobile Number')
    );
    expect(waSrc).toContain('const validWaPhone = getWhatsAppPhone(trimmedPhone)');
  });
});
