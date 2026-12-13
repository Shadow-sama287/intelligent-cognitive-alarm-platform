import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { useTheme, spacing, radius } from "../theme";

export default function SnoozePenaltyBanner({
  snoozeCount = 1,
  currentDifficulty = "hard",
  timeLimitSeconds = 30,
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  return (
    <View style={styles.banner}>
      <Text style={styles.title}>
        ⚠️ Snooze Penalty Active (Snooze #{snoozeCount})
      </Text>
      <Text style={styles.details}>
        Difficulty: {String(currentDifficulty).toUpperCase()} • Time Limit: {timeLimitSeconds}s
      </Text>
    </View>
  );
}

function makeStyles(colors) {
  return StyleSheet.create({
    banner: {
      width: "100%",
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1.5,
      borderColor: colors.amberAccent,
      borderRadius: radius.md,
      padding: spacing.sm,
      marginBottom: spacing.md,
      alignItems: "center",
    },
    title: {
      color: colors.amberAccent,
      fontWeight: "bold",
      fontSize: 14,
      marginBottom: 2,
    },
    details: {
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
  });
}
