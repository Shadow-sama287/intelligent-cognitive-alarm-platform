import { NativeModules, NativeEventEmitter, Platform } from 'react-native';
import * as NotifeeService from './notificationService';

const { AlarmModule } = NativeModules;

/**
 * Universal Native Alarm Service
 * Bridge between React Native and custom Kotlin Native AlarmManager module,
 * with automatic fallback to Notifee trigger notifications for Expo / dev environments.
 */

export const isNativeModuleAvailable = () => {
  return Platform.OS === 'android' && AlarmModule != null;
};

/**
 * Checks whether Android 12+ exact-alarm scheduling permission is granted.
 */
export async function canScheduleExactAlarms() {
  if (isNativeModuleAvailable() && typeof AlarmModule.canScheduleExactAlarms === 'function') {
    try {
      return await AlarmModule.canScheduleExactAlarms();
    } catch (e) {
      console.warn('[NativeAlarm] Could not check exact alarm permission:', e);
    }
  }
  return true;
}

/**
 * Schedules an exact alarm via Kotlin AlarmModule (with days_of_week persistence)
 * or Notifee fallback.
 */
export async function scheduleAlarm(alarm) {
  if (!alarm || !alarm.is_active || !alarm.alarm_time) return;

  const alarmId = String(alarm.id);
  const timeStr = alarm.alarm_time; // "HH:MM"
  const category = alarm.challenge_category || 'math';
  const title = alarm.title || 'Alarm Ringing!';
  const daysOfWeek = Array.isArray(alarm.days_of_week)
    ? alarm.days_of_week.join(',')
    : String(alarm.days_of_week || '');

  if (isNativeModuleAvailable()) {
    try {
      console.log(`[NativeAlarm] Scheduling exact alarm ${alarmId} for ${timeStr} (${daysOfWeek || 'daily'}) via Kotlin module`);
      if (typeof AlarmModule.scheduleAlarmWithDays === 'function') {
        await AlarmModule.scheduleAlarmWithDays(alarmId, timeStr, title, category, daysOfWeek);
      } else {
        await AlarmModule.scheduleAlarm(alarmId, timeStr, title, category);
      }
      return `native-${alarmId}`;
    } catch (e) {
      console.error('[NativeAlarm] Native module failed, falling back to Notifee:', e);
    }
  }

  // Fallback to Notifee local trigger notification
  return await NotifeeService.scheduleLocalAlarmNotification(alarm);
}

/**
 * Cancels a scheduled alarm.
 */
export async function cancelAlarm(alarmId) {
  if (!alarmId) return;
  const idStr = String(alarmId);

  if (isNativeModuleAvailable()) {
    try {
      await AlarmModule.cancelAlarm(idStr);
    } catch (e) {
      console.error('[NativeAlarm] Error cancelling native alarm:', e);
    }
  }

  // Also cancel Notifee trigger if set
  await NotifeeService.cancelAlarmNotification(idStr);
}

/**
 * Stops ongoing ringing audio / vibration service.
 */
export async function stopRingtone() {
  if (isNativeModuleAvailable()) {
    try {
      await AlarmModule.stopRingtone();
      console.log('[NativeAlarm] Native ringtone service stopped.');
    } catch (e) {
      console.error('[NativeAlarm] Error stopping native ringtone:', e);
    }
  }

  // Clear any active Notifee notification status bar alerts (preserving future triggers)
  await NotifeeService.cancelAllDisplayedNotifications();
}

/**
 * Retrieves any pending alarm that launched the app from native AlarmService.
 */
export async function getPendingAlarm() {
  if (isNativeModuleAvailable() && typeof AlarmModule.getPendingAlarm === 'function') {
    try {
      return await AlarmModule.getPendingAlarm();
    } catch (e) {
      console.error('[NativeAlarm] Error reading pending alarm:', e);
    }
  }
  return null;
}

/**
 * Clears the pending native alarm flag once handled by JS.
 */
export async function clearPendingAlarm() {
  if (isNativeModuleAvailable() && typeof AlarmModule.clearPendingAlarm === 'function') {
    try {
      await AlarmModule.clearPendingAlarm();
    } catch (e) {
      console.error('[NativeAlarm] Error clearing pending alarm:', e);
    }
  }
}

/**
 * Subscribes to live native alarm trigger events while the app is running.
 */
export function subscribeNativeAlarmEvents(callback) {
  if (!isNativeModuleAvailable()) {
    return () => {};
  }
  try {
    const emitter = new NativeEventEmitter(AlarmModule);
    const sub = emitter.addListener('onNativeAlarmTriggered', callback);
    return () => sub.remove();
  } catch (e) {
    console.warn('[NativeAlarm] Could not subscribe to native alarm events:', e);
    return () => {};
  }
}

/**
 * Syncs active alarms array across native Android AlarmManager (or Notifee fallback).
 */
export async function syncAllAlarms(alarmsList) {
  if (!Array.isArray(alarmsList)) return;

  if (!isNativeModuleAvailable()) {
    await NotifeeService.syncAllAlarms(alarmsList);
    return;
  }

  for (const alarm of alarmsList) {
    if (alarm.is_active) {
      await scheduleAlarm(alarm);
    } else {
      await cancelAlarm(alarm.id);
    }
  }
}
