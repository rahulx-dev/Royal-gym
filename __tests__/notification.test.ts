import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as Notifications from 'expo-notifications';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
  getPermissionsAsync: vi.fn().mockResolvedValue({ status: 'granted' }),
  requestPermissionsAsync: vi.fn().mockResolvedValue({ status: 'granted' }),
  cancelAllScheduledNotificationsAsync: vi.fn().mockResolvedValue(undefined),
  scheduleNotificationAsync: vi.fn().mockResolvedValue('notification-id'),
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationPriority: { HIGH: 'high' },
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
}));

import { parseSummaryTime, syncDueNotifications } from '../src/services/notificationService';
import { Member } from '../src/types';

describe('Notification Service — notificationService.ts', () => {
  it('parses morning 12-hour AM strings correctly', () => {
    expect(parseSummaryTime('08:00 AM')).toEqual({ hour: 8, minute: 0 });
    expect(parseSummaryTime('10:30 AM')).toEqual({ hour: 10, minute: 30 });
    expect(parseSummaryTime('12:00 AM')).toEqual({ hour: 0, minute: 0 }); // Midnight
  });

  it('parses evening 12-hour PM strings correctly into 24-hour time', () => {
    expect(parseSummaryTime('06:00 PM')).toEqual({ hour: 18, minute: 0 });
    expect(parseSummaryTime('08:00 PM')).toEqual({ hour: 20, minute: 0 });
    expect(parseSummaryTime('09:15 PM')).toEqual({ hour: 21, minute: 15 });
    expect(parseSummaryTime('12:00 PM')).toEqual({ hour: 12, minute: 0 }); // Noon
  });

  it('provides safe fallback of 8:00 AM for invalid or empty time strings', () => {
    expect(parseSummaryTime('')).toEqual({ hour: 8, minute: 0 });
    expect(parseSummaryTime(undefined)).toEqual({ hour: 8, minute: 0 });
    expect(parseSummaryTime('INVALID')).toEqual({ hour: 8, minute: 0 });
  });

  describe('syncDueNotifications', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    const baseMember: Member = {
      id: 'M-101',
      fullName: 'Rahul Sharma',
      phone: '9876543210',
      initials: 'RS',
      status: 'PENDING',
      dueAmount: 500,
      dueStatusText: 'Due ₹500',
      plan: '1 Month Plan',
      planFee: 500,
      totalPaid: 0,
      joinedDate: '01 Dec 2026',
      admissionFee: 0,
      admissionStatus: 'Paid',
      nextDueDate: '2099-01-01', // Rolled forward after recurring billing accrual
      history: [],
    };

    it('schedules reminders for recurring PENDING members even after nextDueDate stepped into next month', async () => {
      await syncDueNotifications([baseMember], true, '08:00 AM', 'Royal Gym', true);
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
      const callArg = vi.mocked(Notifications.scheduleNotificationAsync).mock.calls[0][0];
      expect(callArg.content.body).not.toContain('Rahul Sharma');
      expect(callArg.content.body).not.toContain('₹500');
      expect(callArg.content.body?.toLowerCase()).toContain('membership fees are due');
    });

    it('excludes archived and absent members when absentMonthPolicy is enabled', async () => {
      await syncDueNotifications(
        [
          { ...baseMember, id: 'M-1', isArchived: true },
          { ...baseMember, id: 'M-2', isAbsent: true },
        ],
        true,
        '08:00 AM',
        'Royal Gym',
        true
      );
      expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    });
  });
});
