import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  SchedulableTriggerInputTypes,
  AndroidNotificationPriority,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { Member } from '../types';
import { isMemberBillingPaused } from '../utils/billing';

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
let syncQueuePromise: Promise<boolean> = Promise.resolve(true);

const runSerializedNotificationSync = async (
  members: Member[],
  isEnabled = true,
  summaryTimeStr = '08:00 AM',
  gymName = 'Gym',
  absentMonthPolicy = true
): Promise<boolean> => {
  if (Platform.OS === 'web') return false;
  if (!isEnabled) {
    await cancelAllDueNotifications();
    return false;
  }

  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      await cancelAllDueNotifications();
      return false;
    }
    await setupNotificationChannel();
  } catch {
    return false;
  }

  await cancelAllDueNotifications();

  const dueOrOverdue = members.filter(
    (m) =>
      !m.isArchived &&
      !isMemberBillingPaused(m, absentMonthPolicy) &&
      m.status !== 'PAID' &&
      m.dueAmount > 0
  );

  if (dueOrOverdue.length === 0) return true;

  const { hour, minute } = parseSummaryTime(summaryTimeStr);

  // Privacy-safe lock-screen summary: avoid exposing member names or exact due amounts
  const title = `${gymName || 'Royal Gym'} — Fee Reminder`;
  const body =
    dueOrOverdue.length === 1
      ? 'Membership fees are due for 1 member. Open the app to view details.'
      : `Membership fees are due for ${dueOrOverdue.length} members. Open the app to view details.`;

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
    return true;
  } catch (err) {
    console.warn('Failed to schedule daily due notification:', err);
    return false;
  }
};

export const syncDueNotifications = (
  members: Member[],
  isEnabled = true,
  summaryTimeStr = '08:00 AM',
  gymName = 'Gym',
  absentMonthPolicy = true
): Promise<boolean> => {
  const next = syncQueuePromise.then(
    () =>
      runSerializedNotificationSync(
        members,
        isEnabled,
        summaryTimeStr,
        gymName,
        absentMonthPolicy
      ),
    () =>
      runSerializedNotificationSync(
        members,
        isEnabled,
        summaryTimeStr,
        gymName,
        absentMonthPolicy
      )
  );
  syncQueuePromise = next.catch(() => false);
  return next;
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
      trigger: Platform.OS === 'android' ? { channelId: NOTIFICATION_CHANNEL_ID } : null,
    });
  } catch (err) {
    console.warn('Failed to send immediate notification:', err);
  }
};
