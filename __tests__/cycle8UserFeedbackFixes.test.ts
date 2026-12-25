import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  resolveReceiptValidityPeriod,
  buildReceiptFromHistoryItem,
  resolveLastPaidCycleEndIso,
  getPendingBillingCycles,
  applyMarkPastCycleAbsent,
  processRecurringBilling,
} from '../src/utils/billing';
import { Member, PaymentTransaction, GymSettings } from '../src/types';

const baseSettings: GymSettings = {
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

const readProjectFile = (...parts: string[]) =>
  fs.readFileSync(path.join(process.cwd(), ...parts), 'utf8');

const makeMember = (overrides: Partial<Member>): Member => ({
  id: 'M-1',
  fullName: 'Test Member',
  phone: '9876543210',
  initials: 'TM',
  status: 'PAID',
  dueAmount: 0,
  dueStatusText: 'Fees Cleared',
  plan: '1 Month Plan',
  planFee: 500,
  planDurationMonths: 1,
  totalPaid: 800,
  joinedDate: '01 Nov 2026',
  billingStartDate: '2026-11-01',
  nextDueDate: '2026-12-01',
  admissionFee: 300,
  admissionStatus: 'Paid',
  history: [],
  ...overrides,
});

describe('Cycle 8: Legacy shifted billingStartDate initial receipt validity (01 Nov bug)', () => {
  it('shows 01 Nov 2026 to 01 Dec 2026 (not 01 Dec to 01 Jan) when initial receipt lacks previousNextDueDate and legacy billingStartDate was shifted', () => {
    const member = makeMember({
      id: 'M-273',
      fullName: 'Pravin Kumar',
      joinedDate: '01 Nov 2026',
      billingStartDate: '2026-12-01',
      nextDueDate: '2027-01-01',
    });

    const initialTxn: PaymentTransaction = {
      id: 'TXN-INIT',
      receiptNumber: 'RG-2026-1183',
      memberId: 'M-273',
      memberName: 'Pravin Kumar',
      memberPhone: '9876543210',
      memberInitials: 'PK',
      amount: 800,
      totalFee: 800,
      mode: 'UPI',
      planName: '1 Month Plan',
      periodLabel: 'Nov 2026',
      dateGroup: 'OLDER',
      dateStr: '23 Nov 2026',
      time: '07:56 AM',
      status: 'Completed',
      remainingBalance: 0,
      createdAt: '2026-11-23T02:26:44.250Z',
    };

    const decTxn: PaymentTransaction = {
      ...initialTxn,
      id: 'TXN-DEC',
      receiptNumber: 'RG-2026-1245',
      amount: 500,
      totalFee: 500,
      periodLabel: 'Dec 2026',
      dateStr: '03 Dec 2026',
      createdAt: '2026-12-03T00:28:18.446Z',
      previousNextDueDate: '2027-01-01',
    };

    const initialReceipt = buildReceiptFromHistoryItem({
      item: {
        id: 'HIS-INIT',
        monthYear: 'November 2026',
        date: '23 Nov 2026',
        status: 'Cleared',
        details: 'Initial payment (1 Month Plan + Admission)',
        amount: 800,
        receiptNumber: 'RG-2026-1183',
        mode: 'UPI',
        totalFee: 800,
        remainingBalance: 0,
        planName: '1 Month Plan',
      },
      member,
      settings: baseSettings,
      payments: [decTxn, initialTxn],
    });

    const decReceipt = buildReceiptFromHistoryItem({
      item: {
        id: 'HIS-DEC',
        monthYear: 'December 2026',
        date: '03 Dec 2026',
        status: 'Cleared',
        details: '1 Month Plan fee settled',
        amount: 500,
        receiptNumber: 'RG-2026-1245',
        mode: 'UPI',
        totalFee: 500,
        remainingBalance: 0,
        planName: '1 Month Plan',
      },
      member,
      settings: baseSettings,
      payments: [decTxn, initialTxn],
    });

    expect(initialReceipt.validityPeriod).toBe('01 Nov 2026 to 01 Dec 2026');
    expect(decReceipt.validityPeriod).toBe('01 Dec 2026 to 01 Jan 2027');
  });

  it('backdated paidUpToToday initial receipt stays consistent between live and history views', () => {
    const member = makeMember({
      joinedDate: '01 Nov 2026',
      billingStartDate: '2026-12-25',
      nextDueDate: '2027-01-25',
    });

    const paidUpInitTxn: PaymentTransaction = {
      id: 'TXN-BACKDATE',
      receiptNumber: 'RG-2026-2001',
      memberId: 'M-1',
      memberName: 'Test Member',
      memberPhone: '9876543210',
      memberInitials: 'TM',
      amount: 800,
      totalFee: 800,
      mode: 'UPI',
      planName: '1 Month Plan',
      periodLabel: 'Dec 2026',
      dateGroup: 'TODAY',
      dateStr: '25 Dec 2026',
      time: '10:00 AM',
      status: 'Completed',
      remainingBalance: 0,
      createdAt: '2026-12-25T10:00:00.000Z',
      previousNextDueDate: '2026-12-25',
    };

    const validity = resolveReceiptValidityPeriod({
      member,
      matchedTxn: paidUpInitTxn,
      durationMonths: 1,
      settings: baseSettings,
      isInitialJoining: true,
    });

    expect(validity).toBe('25 Dec 2026 to 25 Jan 2027');
  });
});

describe('Cycle 8: Unpaid accrued cycle must NOT show active future plan', () => {
  it('rewinds paid validity end to 04 Dec 2026 when Dec ₹500 due accrued nextDueDate to 04 Jan 2027', () => {
    const dipu = makeMember({
      id: 'M-252',
      fullName: 'Dipu oraon',
      joinedDate: '04 Nov 2026',
      billingStartDate: '2026-12-04',
      nextDueDate: '2027-01-04',
      dueAmount: 500,
      status: 'PENDING',
      totalPaid: 800,
      lastBilledPeriod: 'December 2026',
    });

    expect(
      resolveLastPaidCycleEndIso(dipu, baseSettings, new Date(2026, 11, 11))
    ).toBe('2026-12-04');
  });

  it('returns null paid validity when Pay Later member has never paid', () => {
    const neverPaid = makeMember({
      joinedDate: '09 Dec 2026',
      billingStartDate: '2026-12-09',
      nextDueDate: '2027-01-09',
      dueAmount: 800,
      status: 'PENDING',
      totalPaid: 0,
      admissionStatus: 'Pending',
    });

    expect(
      resolveLastPaidCycleEndIso(neverPaid, baseSettings, new Date(2026, 11, 11))
    ).toBeNull();
  });
});

describe('Cycle 8: Multi-month pending selector + Mark Past Month Absent (Oct -> Nov absent -> Dec pay)', () => {
  it('breaks down 2 accrued months (Nov + Dec) and lets owner mark Nov absent without touching Dec', () => {
    const rahulJoinedOct = makeMember({
      id: 'M-OCT',
      fullName: 'Rahul Oct',
      joinedDate: '01 Oct 2026',
      billingStartDate: '2026-10-01',
      nextDueDate: '2026-11-01',
      dueAmount: 0,
      totalPaid: 800,
      lastBilledPeriod: 'October 2026',
    });

    // App opens on 15 Dec 2026 -> recurring billing accrues November + December (₹1000)
    const { updatedMembers } = processRecurringBilling(
      [rahulJoinedOct],
      baseSettings,
      () => 'RG-ACCRUE',
      new Date(2026, 11, 15, 10)
    );
    const rahulDec = updatedMembers[0];
    expect(rahulDec.dueAmount).toBe(1000);
    expect(rahulDec.nextDueDate).toBe('2027-01-01');

    const breakdown = getPendingBillingCycles(rahulDec, baseSettings, new Date(2026, 11, 15, 10));
    expect(breakdown.cycles).toHaveLength(2);
    expect(breakdown.cycles[0]).toMatchObject({
      periodLabel: 'November 2026',
      amount: 500,
      isPast: true,
    });
    expect(breakdown.cycles[1]).toMatchObject({
      periodLabel: 'December 2026',
      amount: 500,
      isPast: false,
    });

    // Owner marks November 2026 Absent (₹0) -> due drops from ₹1000 to ₹500
    const afterAbsent = applyMarkPastCycleAbsent(
      rahulDec,
      breakdown.cycles[0],
      baseSettings,
      new Date(2026, 11, 15, 10)
    );
    expect(afterAbsent.dueAmount).toBe(500);
    expect(afterAbsent.waivedPeriods).toContain('November 2026');
    expect(afterAbsent.history?.[0]).toMatchObject({
      monthYear: 'November 2026',
      status: 'Waived',
      amount: 0,
      totalFee: 500,
      remainingBalance: 500,
    });

    // Breakdown now shows only December 2026 (₹500), and recurring billing will not re-bill Nov
    const afterBreakdown = getPendingBillingCycles(
      afterAbsent,
      baseSettings,
      new Date(2026, 11, 15, 10)
    );
    expect(afterBreakdown.cycles).toHaveLength(1);
    expect(afterBreakdown.cycles[0].periodLabel).toBe('December 2026');

    const recheck = processRecurringBilling(
      [afterAbsent],
      baseSettings,
      () => 'RG-RECHECK',
      new Date(2026, 11, 20, 10)
    );
    expect(recheck.updatedMembers[0].dueAmount).toBe(500);
  });

  it('preserves Pending admission fee when marking a missed month Absent', () => {
    const payLaterOct = makeMember({
      joinedDate: '01 Oct 2026',
      billingStartDate: '2026-10-01',
      nextDueDate: '2027-01-01',
      dueAmount: 1800,
      status: 'PENDING',
      totalPaid: 0,
      admissionFee: 300,
      admissionStatus: 'Pending',
      lastBilledPeriod: 'December 2026',
    });

    const breakdown = getPendingBillingCycles(payLaterOct, baseSettings, new Date(2026, 11, 15));
    expect(breakdown.unpaidAdmissionDue).toBe(300);
    expect(breakdown.cycles.map((c) => c.periodLabel)).toEqual([
      'October 2026',
      'November 2026',
      'December 2026',
    ]);

    const afterNovAbsent = applyMarkPastCycleAbsent(
      payLaterOct,
      breakdown.cycles[1],
      baseSettings,
      new Date(2026, 11, 15)
    );
    expect(afterNovAbsent.dueAmount).toBe(1300);
    expect(afterNovAbsent.admissionStatus).toBe('Pending');
  });
});

describe('Cycle 8: UI, Pay Later backdate, Absent toggle & Gradle version sync', () => {
  it('Pay Later disables paidUpToToday on backdated enrollments', () => {
    const addModalSrc = readProjectFile('src', 'components', 'AddMemberModal.tsx');
    const contextSrc = readProjectFile('src', 'context', 'GymContext.tsx');
    expect(addModalSrc).toContain('isCustomDate && !isPayLater');
    expect(contextSrc).toContain('const effectivePaidUpToToday = Boolean(paidUpToToday) && initialPaid > 0');
  });

  it('Member detail allows resuming an already-absent member even when policy is toggled OFF', () => {
    const detailSrc = readProjectFile('src', 'app', 'member', '[id].tsx');
    expect(detailSrc).toContain('(settings.absentMonthPolicy || Boolean(member.isAbsent))');
    expect(detailSrc).not.toContain('Cycle ends ${packInfo.endDateStr}');
  });

  it('RecordPaymentModal exposes multi-month selector and Past Absent button', () => {
    const payModalSrc = readProjectFile('src', 'components', 'RecordPaymentModal.tsx');
    expect(payModalSrc).toContain('getPendingBillingCycles(');
    expect(payModalSrc).toContain('markPastCycleAbsent(');
    expect(payModalSrc).toContain('Absent ₹0');
  });

  it('Android build.gradle versionCode 10 & versionName 1.0.9 match app metadata (and Web restore supports fetch fallback)', () => {
    const versionFile = readProjectFile('VERSION').trim();
    const pkg = JSON.parse(readProjectFile('package.json'));
    const appCfg = JSON.parse(readProjectFile('app.json'));
    const streamSrc = readProjectFile('src', 'utils', 'streamingBackup.ts');

    expect(versionFile).toBe('1.0.9');
    expect(pkg.version).toBe('1.0.9');
    expect(appCfg.expo.version).toBe('1.0.9');
    expect(streamSrc).toContain("typeof (nativeFile as { open?: unknown }).open === 'function'");
    expect(streamSrc).toContain('await fetch(fileUri)');

    const gradlePath = path.join(process.cwd(), 'android', 'app', 'build.gradle');
    if (fs.existsSync(gradlePath)) {
      const gradleSrc = fs.readFileSync(gradlePath, 'utf8');
      expect(gradleSrc).toContain('versionCode 10');
      expect(gradleSrc).toContain('versionName "1.0.9"');
      expect(gradleSrc).toContain('signingConfig signingConfigs.debug');
    }
  });
});
