import React, { useState } from "react";
import { View, Text, TextInput, Button, StyleSheet, Alert } from "react-native";
import { mobileApi } from "../services/api";
import { colors, spacing, radius } from "../theme";

export default function RegisterScreen({ navigation }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const register = async () => {
    if (submitting) return;
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password) {
      Alert.alert("Validation", "Please fill in your name, email, and password.");
      return;
    }
    if (password.length < 8) {
      Alert.alert("Validation", "Password must be at least 8 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      await mobileApi.post("/auth/register", {
        full_name: trimmedName,
        email: trimmedEmail,
        password: password,
      });
      Alert.alert("Success", "Registration successful. Please login.");
      navigation.navigate("Login");
    } catch (error) {
      const detail = error.response?.data?.detail;
      const errorMessage = Array.isArray(detail)
        ? detail.map((d) => d?.msg || String(d)).join("; ")
        : (typeof detail === "string" && detail) || error.message || "Registration failed";
      Alert.alert("Error", errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Register</Text>
      <TextInput
        style={styles.input}
        placeholder="Full Name"
        placeholderTextColor={colors.onSurfaceVariant}
        value={fullName}
        onChangeText={setFullName}
        editable={!submitting}
      />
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
        placeholder="Password (min 8 chars)"
        placeholderTextColor={colors.onSurfaceVariant}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        editable={!submitting}
      />
      <Button title={submitting ? "Creating Account..." : "Register"} onPress={register} disabled={submitting} color={colors.primaryContainer} />
      <View style={styles.spacer} />
      <Button title="Back to Login" onPress={() => navigation.navigate("Login")} disabled={submitting} color={colors.onSurfaceVariant} />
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

