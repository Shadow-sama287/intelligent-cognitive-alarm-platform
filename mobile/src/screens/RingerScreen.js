import React, { useState, useEffect, useMemo } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { Audio } from "expo-av";
import { mobileApi } from "../services/api";
import { scheduleSnoozeNotification } from "../services/notificationService";
import { isAnswerCorrect } from "../services/localChallengeEngine";
import SnoozePenaltyBanner from "../components/SnoozePenaltyBanner";
import ChallengeCard from "../components/ChallengeCard";
import { useTheme, spacing, radius } from "../theme";

const BUNDLED_ALARM_SOUND = require("../../assets/alarm_ringtone.wav");

export default function RingerScreen({
  visible,
  sessionData,
  onDismissSuccess,
  stopSoundExternally,
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [activeSession, setActiveSession] = useState(sessionData);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const [localSound, setLocalSound] = useState(null);
  const [attempts, setAttempts] = useState(1);
  const [startTime, setStartTime] = useState(Date.now());

  useEffect(() => {
    setActiveSession(sessionData);
    setAnswer("");
  }, [sessionData]);

  // Play bundled offline alarm sound locally ONLY IF no external sound controller is provided
  useEffect(() => {
    let soundObject = null;

    async function playAlarmSound() {
      if (visible && !stopSoundExternally) {
        try {
          await Audio.setAudioModeAsync({
            playsInSilentModeIOS: true,
            shouldDuckAndroid: true,
            staysActiveInBackground: true,
          });

          const { sound: newSound } = await Audio.Sound.createAsync(
            BUNDLED_ALARM_SOUND,
            { shouldPlay: true, isLooping: true, volume: 1.0 }
          );

          soundObject = newSound;
          setLocalSound(newSound);
        } catch (error) {
          console.error("Failed to load or play alarm sound:", error);
        }
      }
    }

    playAlarmSound();

    return () => {
      if (soundObject) {
        soundObject.stopAsync();
        soundObject.unloadAsync();
      }
    };
  }, [visible, stopSoundExternally]);

  const stopSound = async () => {
    if (stopSoundExternally) {
      await stopSoundExternally();
    } else if (localSound) {
      try {
        await localSound.stopAsync();
        await localSound.unloadAsync();
      } catch (e) {
        console.error("Error stopping local sound:", e);
      }
    }
  };

  useEffect(() => {
    if (visible) {
      setStartTime(Date.now());
      setAttempts(1);
      setAnswer("");
    }
  }, [visible]);

  const challenge = activeSession?.challenge;

  if (!activeSession) return null;

  const scheduleFallbackSnooze = async (sessionId = null) => {
    try {
      const alarmObj = activeSession?.alarm || {
        id: activeSession?.alarm_id || "local",
        title: activeSession?.alarm_title || "Wake up!",
        challenge_category:
          activeSession?.category || challenge?.category || "math",
      };
      await scheduleSnoozeNotification(alarmObj, 5, sessionId);
    } catch (e) {
      console.warn("[Snooze] Could not schedule re-ring notification:", e);
    }
  };

  const handleSnooze = async () => {
    try {
      setSnoozing(true);

      if (activeSession.is_local || !activeSession.session_id) {
        await stopSound();
        await scheduleFallbackSnooze(null);
        Alert.alert(
          "Alarm Snoozed",
          "Alarm snoozed for 5 minutes. Get ready!"
        );
        setAnswer("");
        if (onDismissSuccess) {
          onDismissSuccess();
        }
        return;
      }

      // Online Backend Snooze — MUST succeed BEFORE stopping alarm sound!
      const response = await mobileApi.post("/sessions/snooze", null, {
        params: { session_id: activeSession.session_id },
      });

      await stopSound();
      const message =
        response.data?.message || "Alarm snoozed successfully!";
      Alert.alert("Alarm Snoozed", message);

      // Schedule OS-level re-ring trigger for +5 minutes with session_id for escalation
      await scheduleFallbackSnooze(activeSession.session_id);

      setAnswer("");
      if (onDismissSuccess) {
        onDismissSuccess();
      }
    } catch (error) {
      console.error("Snooze Error:", error.response?.data || error);
      const detail = error.response?.data?.detail || "Unable to snooze alarm.";

      // If backend session expired in Redis, fallback gracefully to local snooze
      if (
        error.response?.status === 404 &&
        String(detail).includes("Session expired")
      ) {
        await stopSound();
        await scheduleFallbackSnooze(null);
        Alert.alert(
          "Alarm Snoozed",
          "Alarm snoozed for 5 minutes. Get ready!"
        );
        setAnswer("");
        if (onDismissSuccess) {
          onDismissSuccess();
        }
        return;
      }

      // Snooze rejected (e.g., snooze limit reached) — alarm keeps ringing!
      Alert.alert(
        "Snooze Denied",
        typeof detail === "string" ? detail : "Unable to snooze alarm."
      );
    } finally {
      setSnoozing(false);
    }
  };

  const handleSubmit = async (overrideAnswer) => {
    if (loading || snoozing) return;

    const rawAnswer =
      typeof overrideAnswer === "string" ? overrideAnswer : answer;

    if (!rawAnswer || !rawAnswer.trim()) {
      Alert.alert("Validation", "Please enter your answer.");
      return;
    }

    // Handle Local Offline Challenge Verification using shared strict normalizer
    if (activeSession.is_local || challenge?.is_local) {
      if (
        isAnswerCorrect(
          rawAnswer,
          challenge?.correct_answer || "",
          challenge?.category || activeSession?.category || ""
        )
      ) {
        await stopSound();
        const solveTimeSeconds =
          Math.round((Date.now() - startTime) / 1000) || 5;

        const {
          queueOfflineTelemetry,
        } = require("../services/offlineTelemetryService");
        await queueOfflineTelemetry({
          category: challenge?.category || "math",
          difficulty: challenge?.difficulty || "medium",
          solve_time_seconds: solveTimeSeconds,
          attempts: attempts,
          snooze_count: activeSession.snooze_count || 0,
          timestamp: new Date().toISOString(),
        });

        Alert.alert(
          "Alarm Dismissed!",
          `Great job! Solved offline in ${solveTimeSeconds} seconds.`
        );

        setAnswer("");
        if (onDismissSuccess) {
          onDismissSuccess();
        }
      } else {
        setAttempts((prev) => prev + 1);
        setAnswer("");
        Alert.alert("Incorrect", "Wrong answer! Alarm keeps ringing!");
      }
      return;
    }

    // Handle Online Server Challenge Verification
    try {
      setLoading(true);
      const response = await mobileApi.post("/challenges/verify", {
        session_id: activeSession.session_id,
        user_answer: rawAnswer.trim(),
      });

      const result = response.data.data;

      if (result.is_correct && result.session_cleared) {
        await stopSound();
        Alert.alert(
          "Alarm Dismissed! 🎉",
          `All challenges completed! Solved in ${result.time_taken_seconds}s.`
        );
        setAnswer("");
        if (onDismissSuccess) {
          onDismissSuccess();
        }
      } else if (
        result.is_correct &&
        !result.session_cleared &&
        result.new_challenge
      ) {
        // Streak step N of M complete — load next challenge, keep ringer open
        Alert.alert(
          "Step Complete! ✅",
          response.data?.message || "Keep going! Solve the next challenge."
        );
        setAnswer("");
        setActiveSession((prev) => ({
          ...prev,
          challenge: {
            ...result.new_challenge,
            _uid: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          },
          current_streak:
            result.current_streak !== undefined
              ? result.current_streak
              : (prev?.current_streak || 0) + 1,
          required_streak:
            result.required_streak !== undefined
              ? result.required_streak
              : prev?.required_streak,
          time_limit_seconds:
            result.new_challenge?.time_limit_seconds ||
            prev?.time_limit_seconds,
        }));
      } else if (result.time_expired && result.new_challenge) {
        // Time limit expired — load regenerated challenge, keep ringer open
        Alert.alert(
          "Time Expired ⏱️",
          response.data?.message || "Time's up! Solve the new challenge."
        );
        setAnswer("");
        setActiveSession((prev) => ({
          ...prev,
          challenge: {
            ...result.new_challenge,
            _uid: `timeout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          },
          time_limit_seconds:
            result.new_challenge?.time_limit_seconds ||
            prev?.time_limit_seconds,
        }));
      } else {
        setAnswer("");
        Alert.alert("Incorrect", "Wrong answer! Alarm keeps ringing!");
      }
    } catch (error) {
      console.error(error.response?.data || error);
      const detail = error.response?.data?.detail;
      Alert.alert(
        "Verification Failed",
        typeof detail === "string" ? detail : "Unable to verify answer."
      );
    } finally {
      setLoading(false);
    }
  };

  const remainingTimeLimit = Math.max(
    10,
    (activeSession.time_limit_seconds || challenge?.time_limit_seconds || 60) -
      (activeSession.time_penalty_seconds || 0)
  );

  const requiredStreak = Number(activeSession?.required_streak || 1);
  const currentStep = Math.min(
    Number(activeSession?.current_streak || 0) + 1,
    requiredStreak
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={() => {}}
    >
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.title}>⏰ Wake Up!</Text>
            <Text style={styles.subtitle}>
              Solve the challenge to dismiss the alarm
            </Text>

            {requiredStreak > 1 && (
              <View style={styles.streakBadge}>
                <Text style={styles.streakBadgeText}>
                  🔥 Streak Challenge — Step {currentStep} of {requiredStreak}
                </Text>
              </View>
            )}

            {activeSession?.snooze_count > 0 && (
              <SnoozePenaltyBanner
                snoozeCount={activeSession.snooze_count}
                currentDifficulty={
                  activeSession.difficulty || challenge?.difficulty || "hard"
                }
                timeLimitSeconds={remainingTimeLimit}
              />
            )}

            <View style={styles.cardWrapper}>
              <ChallengeCard
                challenge={challenge}
                answer={answer}
                onChangeAnswer={setAnswer}
                onSubmitAnswer={handleSubmit}
                allowHints={false}
                disabled={loading || snoozing}
                submitLabel={loading ? "Verifying..." : "Submit Answer"}
              />
            </View>

            <View style={styles.actionContainer}>
              <TouchableOpacity
                style={[
                  styles.snoozeButton,
                  (loading || snoozing) && { opacity: 0.7 },
                ]}
                onPress={handleSnooze}
                disabled={loading || snoozing}
              >
                <Text style={styles.snoozeButtonText}>
                  {snoozing ? "Snoozing..." : "💤 Snooze (5 min)"}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function makeStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      padding: spacing.lg,
      alignItems: "center",
    },
    title: {
      fontSize: 34,
      fontWeight: "bold",
      marginBottom: 8,
      color: colors.onSurface,
    },
    subtitle: {
      fontSize: 15,
      color: colors.onSurfaceVariant,
      textAlign: "center",
      marginBottom: spacing.md,
    },
    streakBadge: {
      backgroundColor: colors.tertiaryContainer,
      borderWidth: 1,
      borderColor: colors.tertiary,
      borderRadius: radius.full,
      paddingHorizontal: 14,
      paddingVertical: 6,
      marginBottom: spacing.md,
    },
    streakBadgeText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.onTertiaryContainer,
    },
    cardWrapper: {
      width: "100%",
      marginBottom: spacing.md,
    },
    actionContainer: {
      width: "100%",
      gap: 12,
    },
    snoozeButton: {
      width: "100%",
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1.5,
      borderColor: colors.amberAccent,
      padding: 15,
      borderRadius: radius.md,
      alignItems: "center",
    },
    snoozeButtonText: {
      color: colors.amberAccent,
      fontWeight: "bold",
      fontSize: 17,
    },
  });
}
