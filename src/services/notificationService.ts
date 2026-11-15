import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  SchedulableTriggerInputTypes,
  AndroidNotificationPriority,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { Member } from '../types';
import { toLocalISODate } from '../utils/format';

export const NOTIFICATION_CHANNEL_ID = 'royal-gym-dues';

// Configure how notifications appear when app is in foreground (Mobile only)
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/**
 * Creates high-priority notification channel for Android devices
 */
export const setupNotificationChannel = async (): Promise<void> => {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
      name: 'Fee Due Reminders',
      description: 'Daily alerts when gym members have pending or overdue fees',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#007AFF',
      sound: 'default',
    });
  }
};

/**
 * Checks and requests notification permissions
 */
export const requestNotificationPermission = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus === 'granted') {
      await setupNotificationChannel();
      return true;
    }
    return false;
  } catch (err) {
    console.warn('Failed to obtain notification permission:', err);
    return false;
  }
};

/**
 * Parses "08:00 AM", "06:00 PM" into 24-hour hour & minute
 */
export const parseSummaryTime = (timeStr = '08:00 AM'): { hour: number; minute: number } => {
  const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return { hour: 8, minute: 0 };
  let hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  const ampm = (match[3] || '').toUpperCase();
  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;
  const clampedHour = Math.max(0, Math.min(23, isNaN(hour) ? 8 : hour));
  const clampedMinute = Math.max(0, Math.min(59, isNaN(minute) ? 0 : minute));
  return { hour: clampedHour, minute: clampedMinute };
};

/**
 * Cancels all scheduled local notifications
 */
export const cancelAllDueNotifications = async (): Promise<void> => {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Non-blocking
  }
};

/**
 * Scans active members for due/overdue fees and schedules daily reminder on phone
 */
export const syncDueNotifications = async (
  members: Member[],
  isEnabled = true,
  summaryTimeStr = '08:00 AM',
  gymName = 'Gym',
  absentMonthPolicy = true
): Promise<void> => {
  if (Platform.OS === 'web') return;
  if (!isEnabled) {
    await cancelAllDueNotifications();
    return;
  }

  const hasPermission = await requestNotificationPermission();
  if (!hasPermission) return;

  await cancelAllDueNotifications();

  const now = new Date();
  const todayIso = toLocalISODate(now);

  const dueOrOverdue = members.filter(
    (m) =>
      !m.isArchived &&
      (!absentMonthPolicy || !m.isAbsent) &&
      m.status !== 'PAID' &&
      m.dueAmount > 0 &&
      (m.status === 'PARTIAL' || Boolean(m.nextDueDate && m.nextDueDate <= todayIso))
  );

  if (dueOrOverdue.length === 0) return;

  const totalDueAmount = dueOrOverdue.reduce((acc, curr) => acc + curr.dueAmount, 0);
  const { hour, minute } = parseSummaryTime(summaryTimeStr);

  let title = `${gymName || 'Gym'} — Fees Due Today`;
  let body = '';

  if (dueOrOverdue.length === 1) {
    const m = dueOrOverdue[0];
    body = `${m.fullName}'s fee of ₹${m.dueAmount} is due today.`;
  } else {
    const names = dueOrOverdue.slice(0, 2).map((m) => m.fullName).join(', ');
    const moreCount = dueOrOverdue.length - 2;
    body = `${dueOrOverdue.length} members have pending fees (${names}${
      moreCount > 0 ? ` +${moreCount} more` : ''
    }). Total: ₹${totalDueAmount}`;
  }

  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        priority: AndroidNotificationPriority.HIGH,
        badge: dueOrOverdue.length,
        data: { type: 'fee_due_summary', dueCount: dueOrOverdue.length },
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DAILY,
        channelId: NOTIFICATION_CHANNEL_ID,
        hour,
        minute,
      },
    });
  } catch (err) {
    console.warn('Failed to schedule daily due notification:', err);
  }
};

/**
 * Fires an immediate phone banner notification (e.g. for testing or immediate due notice)
 */
export const sendImmediateDueNotification = async (
  title: string,
  body: string
): Promise<void> => {
  if (Platform.OS === 'web') return;
  const hasPermission = await requestNotificationPermission();
  if (!hasPermission) return;

  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        priority: AndroidNotificationPriority.HIGH,
        data: { type: 'immediate_fee_due' },
      },
      trigger: null,
    });
  } catch (err) {
    console.warn('Failed to send immediate notification:', err);
  }
};
