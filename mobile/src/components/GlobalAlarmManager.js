import React, { useState, useEffect, useRef } from "react";
import { View, StyleSheet } from "react-native";
import notifee, { EventType } from "@notifee/react-native";
import { Audio } from "expo-av";
import RingerScreen from "../screens/RingerScreen";
import {
  startRedisSessionForAlarm,
  reRingSnoozedSession,
  cancelNotificationById,
  cancelAllDisplayedNotifications,
} from "../services/notificationService";
import {
  stopRingtone as stopNativeRingtone,
  getPendingAlarm,
  clearPendingAlarm,
  subscribeNativeAlarmEvents,
} from "../services/nativeAlarmService";
import { generateLocalChallenge } from "../services/localChallengeEngine";

const BUNDLED_ALARM_SOUND = require("../../assets/alarm_ringtone.wav");

export default function GlobalAlarmManager({ children }) {
  const [ringerVisible, setRingerVisible] = useState(false);
  const [sessionData, setSessionData] = useState(null);
  const soundRef = useRef(null);
  const isRinging = useRef(false);

  // Helper to start looping alarm ringtone audio (100% offline bundled WAV)
  const startRingtone = async () => {
    try {
      if (soundRef.current) {
        await stopRingtone();
      }

      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        staysActiveInBackground: true,
      });

      const { sound } = await Audio.Sound.createAsync(
        BUNDLED_ALARM_SOUND,
        { shouldPlay: true, isLooping: true, volume: 1.0 }
      );

      soundRef.current = sound;
      console.log("[GlobalAlarmManager] Bundled ringtone started successfully");
    } catch (error) {
      console.error("[GlobalAlarmManager] Error playing ringtone:", error);
    }
  };

  // Helper to stop both JS and native Android ringtone audio
  const stopRingtone = async () => {
    if (soundRef.current) {
      try {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
        soundRef.current = null;
        console.log("[GlobalAlarmManager] JS ringtone stopped");
      } catch (e) {
        console.error("[GlobalAlarmManager] Error stopping JS ringtone:", e);
      }
    }
    await stopNativeRingtone();
  };

  // Process an alarm trigger (from Notifee OR native Android AlarmService)
  const handleAlarmTrigger = async (notification, isInteractivePress = false, isNativeTrigger = false) => {
    const alarmId = notification?.data?.alarm_id;
    const notificationId = notification?.id;
    const triggerType = notification?.data?.type;
    const existingSessionId = notification?.data?.session_id;

    if (!alarmId) return;
    if (isRinging.current) {
      console.log(`[GlobalAlarmManager] Alarm ${alarmId} already ringing, ignoring duplicate trigger.`);
      return;
    }
    isRinging.current = true;

    console.log(`[GlobalAlarmManager] Processing trigger for alarm_id=${alarmId}, type=${triggerType || 'REGULAR'}, native=${isNativeTrigger}`);

    if (isInteractivePress && notificationId) {
      await cancelNotificationById(notificationId);
    }

    // 1. Start bundled JS ringtone if native AlarmService isn't already playing it
    if (!isNativeTrigger) {
      await startRingtone();
    }

    // 2. Fetch backend challenge session (re-ringing escalated snooze session if applicable)
    let session;
    const category = notification?.data?.category || "math";
    try {
      if (triggerType === "SNOOZE_RE_RING" && existingSessionId) {
        session = await reRingSnoozedSession(existingSessionId);
      } else {
        session = await startRedisSessionForAlarm(alarmId, category);
      }
    } catch (error) {
      console.log("[GlobalAlarmManager] Falling back to local challenge due to backend error");
      const fallbackDifficulty = triggerType === "SNOOZE_RE_RING" ? "hard" : "medium";
      const localChallenge = generateLocalChallenge(category, fallbackDifficulty);
      session = {
        session_id: existingSessionId || `local-session-${Date.now()}`,
        is_local: true,
        alarm_id: alarmId,
        category,
        difficulty: fallbackDifficulty,
        snooze_count: triggerType === "SNOOZE_RE_RING" ? 1 : 0,
        challenge: localChallenge,
      };
    }

    // 3. Open full-screen Ringer Screen modal
    setSessionData(session);
    setRingerVisible(true);
  };

  useEffect(() => {
    // 1. Check for cold-start native Android alarm intent
    getPendingAlarm().then(async (pending) => {
      if (pending?.alarm_id) {
        console.log("[GlobalAlarmManager] App opened from native Android AlarmService");
        await clearPendingAlarm();
        await handleAlarmTrigger({ data: pending }, false, true);
      }
    }).catch(console.error);

    // 2. Subscribe to live native Android alarm trigger events
    const unsubscribeNative = subscribeNativeAlarmEvents(async (alarmData) => {
      if (alarmData?.alarm_id) {
        console.log("[GlobalAlarmManager] Live native alarm event received");
        await clearPendingAlarm();
        await handleAlarmTrigger({ data: alarmData }, false, true);
      }
    });

    // 3. Handle Notifee notification tap/launch when app was completely closed
    notifee.getInitialNotification().then(async (initial) => {
      if (initial?.notification?.data?.alarm_id) {
        console.log("[GlobalAlarmManager] App opened from initial Notifee notification");
        await handleAlarmTrigger(initial.notification, true, false);
      }
    }).catch(console.error);

    // 4. Listen for foreground Notifee events
    const unsubscribeNotifee = notifee.onForegroundEvent(async ({ type, detail }) => {
      const { notification } = detail;

      const isAlarmTriggerEvent =
        type === EventType.DELIVERED ||
        type === EventType.PRESS ||
        type === EventType.ACTION_PRESS;

      if (isAlarmTriggerEvent && notification?.data?.alarm_id) {
        console.log(`[GlobalAlarmManager] Foreground event received (type: ${type})`);
        const isPress = type === EventType.PRESS || type === EventType.ACTION_PRESS;
        await handleAlarmTrigger(notification, isPress, false);
      }
    });

    return () => {
      unsubscribeNative();
      unsubscribeNotifee();
      stopRingtone();
    };
  }, []);

  const handleDismissSuccess = async () => {
    console.log("[GlobalAlarmManager] Alarm solved and dismissed");
    await stopRingtone();
    await cancelAllDisplayedNotifications();
    await clearPendingAlarm();
    isRinging.current = false;
    setRingerVisible(false);
    setSessionData(null);
  };

  return (
    <View style={styles.container}>
      {children}
      <RingerScreen
        visible={ringerVisible}
        sessionData={sessionData}
        onDismissSuccess={handleDismissSuccess}
        stopSoundExternally={stopRingtone}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
