import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeMemberDueStatus,
  computeMemberPackBadge,
  formatCycleValidityPeriod,
  getSelectablePaymentMembers,
} from '../src/utils/billing';
import { parseMoneyInput, sanitizeMoneyInputText } from '../src/utils/format';
import { GymSettings, Member } from '../src/types';

const SETTINGS: GymSettings = {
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
    { id: 'p3', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
  ],
};

const makeMember = (overrides: Partial<Member> = {}): Member => ({
  id: 'M-1',
  fullName: 'Test Member',
  phone: '9876543210',
  initials: 'TM',
  status: 'PENDING',
  dueAmount: 500,
  dueStatusText: 'Due ₹500',
  plan: '1 Month Plan',
  planFee: 500,
  totalPaid: 0,
  joinedDate: '21 Dec 2026',
  admissionFee: 300,
  admissionStatus: 'Pending',
  billingStartDate: '2026-12-21',
  nextDueDate: '2027-01-21',
  planDurationMonths: 1,
  history: [],
  ...overrides,
});

const readSrc = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf8');

describe('Cycle 4 — Due vs running plan display, UI and calculation fixes', () => {
  it('shows due now (not "Due in X days") when member has dueAmount and a running cycle', () => {
    // User-reported scenario: due ₹500, plan validity 21 Dec 2026 -> 21 Jan 2027, today 21 Dec.
    const member = makeMember({
      dueAmount: 500,
      status: 'PENDING',
      billingStartDate: '2026-12-21',
      nextDueDate: '2027-01-21',
    });
    const status = computeMemberDueStatus(member, SETTINGS, new Date(2026, 11, 21, 10, 0, 0));
    expect(status.dueStatusText).toBe('Due ₹500');
    expect(status.status).toBe('PENDING');
    expect(status.dueAmount).toBe(500);
    expect(status.isOverdue).toBe(false);
    expect(status.daysRemainingOrOverdue).toBe(0);

    const badge = computeMemberPackBadge({
      dueAmount: 500,
      nextDueDate: '2027-01-21',
      referenceDate: new Date(2026, 11, 21, 10, 0, 0),
    });
    expect(badge.countdownBadgeText).toBe('Due ₹500');
    expect(badge.countdownBadgeType).toBe('warning');
    expect(badge.isPaused).toBe(false);
    expect(badge.diffDays).toBe(31);
  });

  it('does not show "Due in X days" anywhere in member detail UI', () => {
    const detailSrc = readSrc('app/member/[id].tsx');
    expect(detailSrc).not.toContain('Due in ${diffDays}');
    expect(detailSrc).toContain('computeMemberPackBadge(');
    expect(detailSrc).toContain('PENDING DUE');
    expect(detailSrc).toContain('Pending Due:');
  });

  it('keeps cleared/overdue/today/absent-paused pack badges accurate', () => {
    const ref = new Date(2026, 11, 21, 10, 0, 0);

    expect(
      computeMemberPackBadge({ dueAmount: 0, nextDueDate: '2027-01-21', referenceDate: ref })
    ).toMatchObject({ countdownBadgeText: '31 Days Left', countdownBadgeType: 'active' });

    expect(
      computeMemberPackBadge({ dueAmount: 500, nextDueDate: '2026-12-11', referenceDate: ref })
    ).toMatchObject({ countdownBadgeText: 'Overdue by 10 Days', countdownBadgeType: 'expired' });

    expect(
      computeMemberPackBadge({ dueAmount: 500, nextDueDate: '2026-12-21', referenceDate: ref })
    ).toMatchObject({ countdownBadgeText: 'Due Today', countdownBadgeType: 'warning' });

    expect(
      computeMemberPackBadge({
        dueAmount: 0,
        isAbsent: true,
        absentMonthPolicy: true,
        nextDueDate: '2026-12-21',
        referenceDate: ref,
      })
    ).toMatchObject({
      countdownBadgeText: 'Fee Paused (Absent)',
      countdownBadgeType: 'warning',
      isPaused: true,
    });
  });

  it('shows Paused badge instead of Fees Fully Cleared for absent-policy members', () => {
    const detailSrc = readSrc('app/member/[id].tsx');
    const membersSrc = readSrc('app/(tabs)/members.tsx');
    expect(detailSrc).toContain('Absent • Fee Paused');
    expect(detailSrc).toContain('isAbsentPaused');
    expect(membersSrc).toContain('Absent (Fee Paused by Policy)');
    expect(membersSrc).toMatch(/>\s*Paused\s*</);
  });

  it('computes month-end cycle validity start with the joining anchor day', () => {
    expect(formatCycleValidityPeriod('2026-02-28', 1, '2026-01-31')).toBe(
      '31 Jan 2026 to 28 Feb 2026'
    );
    // Existing month-end / regular cases stay intact.
    expect(formatCycleValidityPeriod('2026-03-31', 1, '2026-01-31')).toBe(
      '28 Feb 2026 to 31 Mar 2026'
    );
    expect(formatCycleValidityPeriod('2027-01-01', 1, '2026-01-01')).toBe(
      '01 Dec 2026 to 01 Jan 2027'
    );
  });

  it('treats a trailing decimal dot (mid-typing "500.") as 500 instead of invalid/₹1 Crore', () => {
    expect(sanitizeMoneyInputText('500.')).toBe('500.');
    expect(parseMoneyInput('500.', { allowZero: true })).toBe(500);
    expect(parseMoneyInput('500.')).toBe(500);
    expect(parseMoneyInput('0.', { allowZero: true })).toBe(0);
    expect(parseMoneyInput('0.', { allowZero: false })).toBeNull();
    expect(parseMoneyInput('.')).toBeNull();
    expect(parseMoneyInput('500.50')).toBe(501);
  });

  it('keeps plan fee dot-typing safe in Settings (no MAX_MONEY_AMOUNT jump)', () => {
    // With parseMoneyInput accepting "500.", the settings handler receives 500, not null -> 1 Crore.
    const sanitized = sanitizeMoneyInputText('500.');
    const parsed = sanitized ? parseMoneyInput(sanitized, { allowZero: true }) : 0;
    expect(parsed).toBe(500);
    expect(parsed).not.toBe(10000000);
  });

  it('selects the pre-selected archived member instead of the first active member in payment modal', () => {
    const archived = makeMember({ id: 'M-ARCH', fullName: 'Archived Guy', isArchived: true });
    const active1 = makeMember({ id: 'M-1', fullName: 'Active One', isArchived: false });
    const active2 = makeMember({ id: 'M-2', fullName: 'Active Two', isArchived: false });

    const withPre = getSelectablePaymentMembers([active1, archived, active2], 'M-ARCH');
    expect(withPre.map((m) => m.id)).toEqual(['M-ARCH', 'M-1', 'M-2']);

    const withoutPre = getSelectablePaymentMembers([active1, archived, active2]);
    expect(withoutPre.map((m) => m.id)).toEqual(['M-1', 'M-2']);

    expect(readSrc('components/RecordPaymentModal.tsx')).toContain(
      'getSelectablePaymentMembers(members, preSelectedMemberId)'
    );
  });

  it('WhatsApp reminder never uses ₹0 for a paid member and uses net plan fee instead', () => {
    const waSrc = readSrc('components/WhatsAppReminderModal.tsx');
    expect(waSrc).toContain('resolveEffectivePlanFee(');
    expect(waSrc).toContain("hasPendingDue ? 'Pending' : 'Next Fee'");
  });
});
