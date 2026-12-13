import notifee, {
  AndroidCategory,
  AndroidImportance,
  AndroidVisibility,
  TriggerType,
} from '@notifee/react-native';
import { Platform } from 'react-native';
import { mobileApi } from './api';

// ─────────────────────────────────────────────────────────
// 1. Permissions
// ─────────────────────────────────────────────────────────

/**
 * Requests OS notification permissions via Notifee.
 * Returns true if permission granted, false otherwise.
 */
export async function requestNotificationPermissions() {
  if (Platform.OS === 'web') return false;
  try {
    const settings = await notifee.requestPermission();
    // authorizationStatus >= 1 means AUTHORIZED or PROVISIONAL
    return settings.authorizationStatus >= 1;
  } catch (e) {
    console.error('[Notifee] Error requesting permissions:', e);
    return false;
  }
}

// ─────────────────────────────────────────────────────────
// 2. Notification Channel (Android)
// ─────────────────────────────────────────────────────────

/**
 * Creates a high-priority Android notification channel for alarms.
 * On iOS, channels are not used — returns 'default'.
 */
export async function createAlarmChannel() {
  if (Platform.OS !== 'android') return 'default';

  return await notifee.createChannel({
    id: 'icap_alarm_channel_v3',
    name: 'ICAP Full Screen Alarms',
    importance: AndroidImportance.HIGH,
    sound: 'default',
    vibration: true,
    vibrationPattern: [300, 500, 300, 500],
    visibility: AndroidVisibility.PUBLIC,
    bypassDnd: true,
  });
}

// ─────────────────────────────────────────────────────────
// 3. Time Utilities
// ─────────────────────────────────────────────────────────

/**
 * Calculates the next trigger timestamp (in ms) for an alarm time string "HH:MM".
 * If the time has already passed today, schedules for tomorrow.
 */
function getNextTriggerTimestamp(alarmTimeStr) {
  if (!alarmTimeStr) return null;
  const parts = alarmTimeStr.split(':').map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return null;

  const [hours, minutes] = parts;
  if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const now = new Date();
  const trigger = new Date();
  trigger.setHours(hours, minutes, 0, 0);

  // If the alarm time has already passed today, schedule for tomorrow
  if (trigger <= now) {
    trigger.setDate(trigger.getDate() + 1);
  }
  return trigger.getTime();
}

// ─────────────────────────────────────────────────────────
// 4. Schedule / Cancel Alarms
// ─────────────────────────────────────────────────────────

/**
 * Schedules an exact alarm with Full-Screen Intent using Notifee.
 *
 * Key Android features:
 * - alarmManager.allowWhileIdle: fires even in Doze / Battery Saver mode
 * - fullScreenAction: wakes screen + shows over lock screen
 * - AndroidCategory.ALARM: OS treats this as a real alarm (priority handling)
 * - ongoing + autoCancel:false: user cannot swipe it away
 */
export async function scheduleLocalAlarmNotification(alarm) {
  if (!alarm || !alarm.is_active || !alarm.alarm_time) return;

  const notificationId = `alarm-${alarm.id}`;

  // Cancel any existing notification for this alarm first
  await cancelAlarmNotification(alarm.id);

  const timestamp = getNextTriggerTimestamp(alarm.alarm_time);
  if (!timestamp) return;

  const channelId = await createAlarmChannel();

  const trigger = {
    type: TriggerType.TIMESTAMP,
    timestamp: timestamp,
    alarmManager: {
      allowWhileIdle: true, // Survives Android Doze mode
    },
  };

  try {
    await notifee.createTriggerNotification(
      {
        id: notificationId,
        title: `⏰ ${alarm.title || 'Alarm Ringing!'}`,
        body: 'Time to wake up! Complete your cognitive challenge.',
        data: {
          alarm_id: String(alarm.id),
          category: alarm.challenge_category || 'math',
          type: 'LOCAL_ALARM_TRIGGER',
        },
        android: {
          channelId: channelId,
          category: AndroidCategory.ALARM,
          importance: AndroidImportance.HIGH,
          // Full-Screen Intent — wakes screen and shows over lock screen
          fullScreenAction: {
            id: 'default',
            launchActivity: 'default',
          },
          pressAction: {
            id: 'default',
            launchActivity: 'default',
          },
          ongoing: true,
          autoCancel: false,
          actions: [
            {
              title: 'Solve Challenge',
              pressAction: { 
                id: 'solve',
                launchActivity: 'default',
              },
            },
          ],
        },
      },
      trigger,
    );
    console.log(
      `[Notifee] Scheduled alarm ${alarm.id} → ${new Date(timestamp).toLocaleString()}`,
    );
    return notificationId;
  } catch (error) {
    console.error(`[Notifee] Error scheduling alarm ${alarm.id}:`, error);
    throw error;
  }
}

/**
 * Cancels a scheduled Notifee alarm notification by alarm ID.
 */
export async function cancelAlarmNotification(alarmId) {
  try {
    await notifee.cancelNotification(`alarm-${alarmId}`);
  } catch (e) {
    // Silently ignore if not scheduled
  }
}

/**
 * Schedules an OS-level Notifee trigger notification to re-ring a snoozed alarm.
 * Must be called immediately after the /sessions/snooze API call succeeds.
 * Without this, the alarm goes silent forever after snooze — the OS never re-fires it.
 *
 * @param {object} alarm         - Alarm object with id, title, challenge_category
 * @param {number} snoozeMinutes - Minutes until re-ring (default: 5)
 * @returns {string} The scheduled notification ID
 */
export async function scheduleSnoozeNotification(alarm, snoozeMinutes = 5, sessionId = null) {
  const triggerTime = Date.now() + snoozeMinutes * 60 * 1000;
  const channelId = await createAlarmChannel();
  const alarmIdStr = String(alarm?.id || 'local');
  const notificationId = `snooze-${alarmIdStr}`;

  // Cancel any previous snooze trigger for this alarm first (prevents duplicates)
  try { await notifee.cancelNotification(notificationId); } catch (_) {}

  await notifee.createTriggerNotification(
    {
      id: notificationId,
      title: `⏰ Snoozed Alarm Ringing! (${alarm?.title || 'Wake up!'})`,
      body: 'Your snooze duration has ended. Complete the challenge now!',
      data: {
        alarm_id: alarmIdStr,
        category: alarm?.challenge_category || 'math',
        type: 'SNOOZE_RE_RING',
        ...(sessionId ? { session_id: String(sessionId) } : {}),
      },
      android: {
        channelId,
        category: AndroidCategory.ALARM,
        importance: AndroidImportance.HIGH,
        fullScreenAction: { id: 'default', launchActivity: 'default' },
        pressAction: { id: 'default', launchActivity: 'default' },
        ongoing: true,
        autoCancel: false,
      },
    },
    {
      type: TriggerType.TIMESTAMP,
      timestamp: triggerTime,
      alarmManager: { allowWhileIdle: true },
    }
  );

  console.log(`[Notifee] Snooze re-ring scheduled for alarm ${alarm.id} in ${snoozeMinutes} min → ${new Date(triggerTime).toLocaleTimeString()}`);
  return notificationId;
}

/**
 * Cancels any displayed or triggered notification by its exact notification ID.
 */
export async function cancelNotificationById(notificationId) {
  if (!notificationId) return;
  try {
    await notifee.cancelNotification(notificationId);
    console.log(`[Notifee] Cancelled displayed notification: ${notificationId}`);
  } catch (e) {
    console.error(`[Notifee] Error cancelling notification ${notificationId}:`, e);
  }
}

/**
 * Cancels all currently displayed notifications in the status bar tray.
 */
export async function cancelAllDisplayedNotifications() {
  try {
    await notifee.cancelDisplayedNotifications();
    console.log('[Notifee] Cancelled all displayed notifications (triggers preserved)');
  } catch (e) {
    console.error('[Notifee] Error cancelling displayed notifications:', e);
  }
}


// ─────────────────────────────────────────────────────────
// 5. Bulk Sync
// ─────────────────────────────────────────────────────────

/**
 * Syncs all database alarms with OS-level Notifee triggers.
 * Cancels only regular `alarm-*` triggers so active `snooze-*` triggers are preserved.
 */
export async function syncAllAlarms(alarmsList) {
  if (!Array.isArray(alarmsList)) return;

  try {
    const existingIds = await notifee.getTriggerNotificationIds();
    const regularAlarmIds = existingIds.filter((id) => id.startsWith('alarm-'));
    if (regularAlarmIds.length > 0) {
      await notifee.cancelTriggerNotifications(regularAlarmIds);
    }

    // Re-schedule only active alarms
    for (const alarm of alarmsList) {
      if (alarm.is_active) {
        await scheduleLocalAlarmNotification(alarm);
      }
    }

    console.log(`[Notifee] Synced ${alarmsList.filter(a => a.is_active).length} active alarms`);
  } catch (e) {
    console.error('[Notifee] Error syncing alarms:', e);
  }
}

/**
 * Re-rings an existing snoozed Redis session on the backend, preserving
 * snooze_count, escalated difficulty, and time penalties.
 */
export async function reRingSnoozedSession(sessionId) {
  const res = await mobileApi.post('/sessions/re-ring', null, {
    params: { session_id: sessionId },
  });
  return res.data?.data || res.data;
}

// ─────────────────────────────────────────────────────────
// 6. Test Alarm (Debug)
// ─────────────────────────────────────────────────────────

/**
 * Triggers a test alarm notification N seconds from now.
 * Useful for quick debugging of full-screen intent and sound.
 */
export async function triggerTestAlarm(alarm, delaySeconds = 5) {
  const timestamp = Date.now() + delaySeconds * 1000;
  const channelId = await createAlarmChannel();
  const notificationId = `test-alarm-${alarm?.id || Date.now()}`;

  const trigger = {
    type: TriggerType.TIMESTAMP,
    timestamp: timestamp,
    alarmManager: {
      allowWhileIdle: true,
    },
  };

  return await notifee.createTriggerNotification(
    {
      id: notificationId,
      title: `⏰ ${alarm?.title || 'Test Alarm Ringing!'}`,
      body: 'Wake up! Complete your cognitive challenge to turn off the alarm.',
      data: {
        alarm_id: String(alarm?.id || 1),
        category: alarm?.challenge_category || 'math',
        type: 'LOCAL_ALARM_TRIGGER',
      },
      android: {
        channelId: channelId,
        category: AndroidCategory.ALARM,
        importance: AndroidImportance.HIGH,
        fullScreenAction: {
          id: 'default',
          launchActivity: 'default',
        },
        pressAction: {
          id: 'default',
          launchActivity: 'default',
        },
        ongoing: true,
        autoCancel: false,
        actions: [
          {
            title: 'Solve Challenge',
            pressAction: {
              id: 'solve',
              launchActivity: 'default',
            },
          },
        ],
      },
    },
    trigger,
  );
}

// ─────────────────────────────────────────────────────────
// 7. Backend Session Helper
// ─────────────────────────────────────────────────────────

/**
 * Calls FastAPI backend to start a Redis-backed alarm session.
 * This creates a cognitive challenge session when an alarm fires.
 */
export async function startRedisSessionForAlarm(alarmId, category = 'math') {
  try {
    const res = await mobileApi.post('/sessions/start', null, {
      params: {
        alarm_id: alarmId,
        category: category,
      },
      timeout: 10000,
    });
    return {
      ...res.data.data,
      alarm_id: alarmId,
      is_local: false,
    };
  } catch (error) {
    console.log('[NotificationService] Server session creation failed/offline:', error?.message);
    throw error;
  }
}
