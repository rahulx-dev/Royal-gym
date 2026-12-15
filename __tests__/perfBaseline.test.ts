import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import { computeMemberDueStatus, processRecurringBilling } from '../src/utils/billing';
import { calculateFinancialStats } from '../src/utils/stats';
import { createEnvelopePersistenceCoordinator } from '../src/utils/persistenceQueue';
import { DatabaseEnvelope, GymSettings, Member, PaymentTransaction } from '../src/types';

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
  whatsAppTemplate: '',
  plans: [
    { id: 'p1', name: '1 Month Plan', durationMonths: 1, fee: 500 },
    { id: 'p3', name: '3 Months Plan', durationMonths: 3, fee: 1400 },
  ],
};

const NOW = new Date(2026, 11, 15, 10, 0, 0);

function buildFakeDataset() {
  const members: Member[] = [];
  const payments: PaymentTransaction[] = [];
  for (let i = 0; i < 500; i++) {
    const day = String((i % 28) + 1).padStart(2, '0');
    members.push({
      id: `M-${2000 + i}`,
      fullName: `Test Member ${i}`,
      phone: `98765${String(10000 + i).slice(-5)}`,
      initials: `T${i}`,
      status: i % 5 === 0 ? 'PENDING' : 'PAID',
      dueAmount: i % 5 === 0 ? 500 : 0,
      dueStatusText: i % 5 === 0 ? 'Due ₹500' : 'Fees Cleared',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 500 * 60,
      joinedDate: `01 Jan 2022`,
      admissionFee: 300,
      admissionStatus: 'Paid',
      billingStartDate: '2022-01-01',
      nextDueDate: i % 5 === 0 ? '2026-12-01' : `2026-12-${day}`,
      lastBilledPeriod: 'November 2026',
      history: [],
    });
    for (let y = 2022; y <= 2026; y++) {
      for (let m = 0; m < 12; m++) {
        if (y === 2026 && m > 11) break;
        const when = new Date(y, m, Math.min(28, (i % 28) + 1), 11, 0, 0);
        payments.push({
          id: `T-${i}-${y}-${m}`,
          receiptNumber: `RG-2026-${1000 + i * 60 + m}`,
          memberId: `M-${2000 + i}`,
          memberName: `Test Member ${i}`,
          memberPhone: `98765${String(10000 + i).slice(-5)}`,
          memberInitials: `T${i}`,
          amount: 500,
          mode: 'UPI',
          planName: '1 Month Plan',
          periodLabel: 'Dec 2026',
          dateGroup: 'TODAY',
          dateStr: '01 Jan 2026',
          time: '11:00 AM',
          status: 'Completed',
          remainingBalance: 0,
          createdAt: when.toISOString(),
          dateConfidence: 'exact',
        });
      }
    }
  }
  return { members, payments };
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return Number(s[Math.floor(s.length / 2)].toFixed(2));
}

async function measure(fn: () => void | Promise<void>, runs = 5): Promise<number> {
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await fn();
    times.push(performance.now() - t0);
  }
  return median(times);
}

describe('Performance baseline — 500 members, 5 years of payments (30,000 txns)', () => {
  it('reports timings for list open, search, dashboard totals, renewal and payment save', async () => {
    const { members, payments } = buildFakeDataset();
    expect(members).toHaveLength(500);
    expect(payments).toHaveLength(500 * 60);

    const listOpenMs = await measure(() => {
      for (let i = 0; i < members.length; i++) {
        computeMemberDueStatus(members[i], SETTINGS, NOW);
      }
    });

    const searchMs = await measure(() => {
      const q = 'member 42';
      members.filter(
        (m) =>
          m.fullName.toLowerCase().includes(q) ||
          m.phone.includes(q) ||
          m.id.toLowerCase().includes(q)
      );
    });

    let seq = 100000;
    const renewMs = await measure(() => {
      processRecurringBilling(members, SETTINGS, () => `RG-X-${seq++}`, NOW);
    });

    let statsOut: ReturnType<typeof calculateFinancialStats> | null = null;
    const dashboardMs = await measure(() => {
      statsOut = calculateFinancialStats(members, payments, NOW);
    });
    expect(statsOut).toBeTruthy();

    const coordinator = createEnvelopePersistenceCoordinator({
      writePrimary: async () => false,
      writeFallbackFile: async (env) => {
        JSON.stringify(env);
        return true;
      },
      writeCompactAsync: async () => {},
    });
    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: NOW.toISOString(),
      settings: SETTINGS,
      members,
      payments,
      receiptSeq: 40000,
      memberSeq: 2500,
    };
    const saveMs = await measure(async () => {
      const ok = await coordinator.enqueueImmediate(envelope);
      expect(ok).toBe(true);
    });

    // eslint-disable-next-line no-console
    console.log(
      `PERF_BASELINE ${JSON.stringify({
        members: members.length,
        payments: payments.length,
        listOpenMs,
        searchMs,
        dashboardMs,
        renewMs,
        paymentSaveMs: saveMs,
      })}`
    );

    expect(listOpenMs).toBeLessThan(2000);
    expect(searchMs).toBeLessThan(500);
    expect(dashboardMs).toBeLessThan(2000);
    expect(saveMs).toBeLessThan(5000);
  });
});
