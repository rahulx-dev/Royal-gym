import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { computeMemberPackBadge } from '../src/utils/billing';
import { normalizeDialNumber } from '../src/utils/whatsapp';
import { computeDueMembersForStatementMonth } from '../src/utils/stats';
import { Member } from '../src/types';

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
  joinedDate: '01 Oct 2026',
  admissionFee: 0,
  admissionStatus: 'Paid',
  billingStartDate: '2026-10-01',
  nextDueDate: '2026-11-01',
  planDurationMonths: 1,
  history: [],
  ...overrides,
});

const readSrc = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf8');

describe('Cycle 5 — release readiness fixes', () => {
  it('normalizes 0-prefixed and +91 numbers into a valid +91 dialer number', () => {
    expect(normalizeDialNumber('9876543210')).toBe('+919876543210');
    expect(normalizeDialNumber('09876543210')).toBe('+919876543210');
    expect(normalizeDialNumber('+91 98765 43210')).toBe('+919876543210');
    expect(normalizeDialNumber('919876543210')).toBe('+919876543210');
    expect(normalizeDialNumber('123')).toBe('');
    expect(normalizeDialNumber('')).toBe('');
  });

  it('shows an Archived badge (not a running/expired countdown) for archived members', () => {
    const badge = computeMemberPackBadge({
      dueAmount: 0,
      isArchived: true,
      nextDueDate: '2026-12-01',
      referenceDate: new Date(2026, 11, 21),
    });
    expect(badge.countdownBadgeText).toBe('Archived');
    expect(badge.isPaused).toBe(true);
  });

  it('keeps absent members in statement dues when absent month policy is OFF', () => {
    const absentMember = makeMember({ isAbsent: true });
    const targetDate = new Date(2026, 10, 1); // November 2026

    const policyOn = computeDueMembersForStatementMonth({
      members: [absentMember],
      paidByMemberMap: new Map(),
      isCurrentMonth: false,
      targetDate,
      displayMonthString: 'November 2026',
      absentMonthPolicy: true,
    });
    expect(policyOn).toHaveLength(0);

    const policyOff = computeDueMembersForStatementMonth({
      members: [absentMember],
      paidByMemberMap: new Map(),
      isCurrentMonth: false,
      targetDate,
      displayMonthString: 'November 2026',
      absentMonthPolicy: false,
    });
    expect(policyOff).toHaveLength(1);
    expect(policyOff[0].dueAmount).toBe(500);

    const currentMonthPolicyOff = computeDueMembersForStatementMonth({
      members: [absentMember],
      paidByMemberMap: new Map(),
      isCurrentMonth: true,
      targetDate: new Date(2026, 11, 21),
      displayMonthString: 'December 2026',
      absentMonthPolicy: false,
    });
    expect(currentMonthPolicyOff).toHaveLength(1);
  });

  it('wires archived member UI, dialer, paused PDF badge and dead modal cleanup', () => {
    const detailSrc = readSrc('app/member/[id].tsx');
    expect(detailSrc).toContain('openPhoneDialer(member.phone)');
    expect(detailSrc).not.toContain('tel:${member.phone');
    expect(detailSrc).toContain('Archived Member');
    expect(detailSrc).toContain("'ARCHIVED MEMBER'");
    expect(detailSrc).toContain('{!member.isArchived && (');

    const pdfSrc = readSrc('services/pdfService.ts');
    expect(pdfSrc).toContain('PAUSED (ABSENT)');
    expect(pdfSrc).toContain('pausedCount');

    const contextSrc = readSrc('context/GymContext.tsx');
    expect(contextSrc).toContain('status: isFrozen ?');
    expect(contextSrc).toContain('dueStatusText: isFrozen');

    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    expect(paymentsSrc).toContain('absentMonthPolicy: settings.absentMonthPolicy');

    const membersSrc = readSrc('app/(tabs)/members.tsx');
    const homeSrc = readSrc('app/(tabs)/index.tsx');
    expect(membersSrc).not.toContain('MemberDetailModal');
    expect(homeSrc).not.toContain('MemberDetailModal');
  });
});
