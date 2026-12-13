import React, { useState } from "react";
import { View, Text, TextInput, Button, StyleSheet, Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { mobileApi } from "../services/api";
import { colors, spacing, radius } from "../theme";

export default function LoginScreen({ navigation }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const login = async () => {
    if (submitting) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      Alert.alert("Validation", "Please enter both email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const requestBody = `username=${encodeURIComponent(trimmedEmail)}&password=${encodeURIComponent(password)}`;

      const response = await mobileApi.post("/auth/login", requestBody, {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      });

      const token = response.data.access_token;
      const refreshToken = response.data.refresh_token;
      await AsyncStorage.setItem("user_token", token);
      if (refreshToken) {
        await AsyncStorage.setItem("refresh_token", refreshToken);
      }
      
      navigation.replace("Main");
    } catch (error) {
      const detail = error.response?.data?.detail;
      const errorMsg = Array.isArray(detail)
        ? detail.map((d) => d?.msg || String(d)).join("; ")
        : (typeof detail === "string" && detail) || error.message || "Network / Credentials error";

      console.error("[Login Failed]", error);
      Alert.alert("Login Failed", errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Intelligent Cognitive Alarm</Text>
      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor={colors.onSurfaceVariant}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        editable={!submitting}
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor={colors.onSurfaceVariant}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        editable={!submitting}
      />
      <Button title={submitting ? "Signing In..." : "Login"} onPress={login} disabled={submitting} color={colors.primaryContainer} />
      <View style={styles.spacer} />
      <Button title="Create Account" onPress={() => navigation.navigate("Register")} disabled={submitting} color={colors.onSurfaceVariant} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    marginBottom: spacing.lg,
    textAlign: "center",
    color: colors.onSurface,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 12,
    marginBottom: 15,
    borderRadius: radius.sm,
    color: colors.onSurface,
    backgroundColor: colors.surfaceContainerLow,
  },
  spacer: {
    height: 10,
  },
});