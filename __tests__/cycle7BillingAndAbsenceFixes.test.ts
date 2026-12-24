import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as billing from '../src/utils/billing';
import { applyToggleMemberAbsent } from '../src/utils/billing';
import { Member, GymSettings } from '../src/types';

const baseSettings = {
  gymName: 'Royal Gym',
  location: 'Main Road',
  gymAddress: 'Main Road',
  ownerName: 'Owner',
  phone: '9876543210',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 300,
  dueDatePolicy: 'Same day as joining date',
  absentMonthPolicy: true,
  notificationReminders: false,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate: '',
  plans: [],
} as unknown as GymSettings;

const readSrc = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), 'src', rel), 'utf8');

const computeJoin = (billing as Record<string, unknown>).computeInitialJoinSchedule as (params: {
  effectiveJoinIso: string;
  durationMonths: number;
  dueDatePolicy: string;
  preferredDay: number;
  paidUpToToday?: boolean;
  referenceDate?: Date;
}) => { nextDueDate: string; lastBilledPeriod: string; skipBackdateAccrual: boolean };

describe('Cycle 7: backdated admission paid later starts a full cycle from payment day', () => {
  it('member joined 18 Oct, paid on 5 Nov gets next due 5 Dec (not 18 Nov)', () => {
    const join = computeJoin({
      effectiveJoinIso: '2026-10-18',
      durationMonths: 1,
      dueDatePolicy: 'Same day as joining date',
      preferredDay: 18,
      paidUpToToday: true,
      referenceDate: new Date(2026, 10, 5, 12),
    });

    expect(join.nextDueDate).toBe('2026-12-05');
    expect(join.skipBackdateAccrual).toBe(true);
    expect(join.lastBilledPeriod).toBe('November 2026');
  });

  it('multi-month backdated admission paid later starts a full multi-month cycle from payment day', () => {
    const join = computeJoin({
      effectiveJoinIso: '2026-09-10',
      durationMonths: 3,
      dueDatePolicy: 'Same day as joining date',
      preferredDay: 10,
      paidUpToToday: true,
      referenceDate: new Date(2026, 10, 5, 12),
    });

    expect(join.nextDueDate).toBe('2027-02-05');
    expect(join.skipBackdateAccrual).toBe(true);
  });

  it('member added on the joining day keeps the normal joining-day cycle', () => {
    const join = computeJoin({
      effectiveJoinIso: '2026-11-05',
      durationMonths: 1,
      dueDatePolicy: 'Same day as joining date',
      preferredDay: 5,
      paidUpToToday: true,
      referenceDate: new Date(2026, 10, 5, 12),
    });

    expect(join.nextDueDate).toBe('2026-12-05');
    expect(join.skipBackdateAccrual).toBe(false);
  });

  it('billing anchor day comes from billingStartDate before joinedDate across billing helpers', () => {
    const gxCtx = readSrc('context/GymContext.tsx');
    const billingSrc = readSrc('utils/billing.ts');
    expect(gxCtx).toContain('targetMember.billingStartDate || targetMember.joinedDate');
    expect(billingSrc).toContain('parseFlexibleDate(m.billingStartDate || m.joinedDate)');
    expect(billingSrc).toContain('parseFlexibleDate(target.billingStartDate || target.joinedDate)');
    expect(gxCtx).toContain('billingStartDate: billingStartIso');
  });
});

describe('Cycle 7: absent members can be paused from member detail', () => {
  it('member detail screen wires the Mark Absent toggle', () => {
    const src = readSrc('app/member/[id].tsx');
    expect(src).toContain('toggleMemberAbsent');
    expect(src).toContain('Mark Absent (Pause Billing)');
    expect(src).toContain('Mark Present (Resume Billing)');
  });

  it('settings explains that absent policy applies to members marked absent', () => {
    expect(readSrc('app/(tabs)/settings.tsx')).toContain(
      'Skip billing for members marked absent'
    );
  });

  it('marking a member absent freezes dues and resuming after 7+ days moves billing past today', () => {
    const member: Member = {
      id: 'M-ABS',
      fullName: 'Absent Member',
      phone: '9876543210',
      initials: 'AM',
      status: 'PENDING',
      dueAmount: 500,
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500,
      joinedDate: '18 Oct 2026',
      billingStartDate: '2026-10-18',
      nextDueDate: '2026-11-18',
      admissionFee: 0,
      admissionStatus: 'Paid',
      history: [],
    };

    const absent = applyToggleMemberAbsent(member, baseSettings, new Date(2026, 10, 5, 12));
    expect(absent.isAbsent).toBe(true);
    expect(absent.dueStatusText).toBe('Absent (Fee Paused by Policy)');

    const resumed = applyToggleMemberAbsent(
      { ...absent, pausedDueAmount: 500 },
      baseSettings,
      new Date(2026, 11, 24, 12)
    );
    expect(resumed.isAbsent).toBe(false);
    expect(resumed.nextDueDate).toBe('2027-01-18');
  });
});

describe('Cycle 7: pending due rows in payment history show the due amount', () => {
  it('member detail history shows remainingBalance/totalFee for Pending rows instead of ₹0', () => {
    const src = readSrc('app/member/[id].tsx');
    expect(src).toContain("item.status === 'Pending'");
    expect(src).toContain('item.remainingBalance ?? item.totalFee ?? (item.amount || 0)');
  });
});
