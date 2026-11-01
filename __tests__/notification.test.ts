import { describe, it, expect, vi } from 'vitest';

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

import { parseSummaryTime } from '../src/services/notificationService';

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
});
