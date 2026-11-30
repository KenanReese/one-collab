import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, session } from "../api";
import { Button, ErrorBanner, Input } from "../components";
import { colors } from "../theme";

export function AuthScreen({ onSignedIn }: { onSignedIn: (token: string) => void }) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      const { token } =
        mode === "register"
          ? await api.register(form)
          : await api.login({ email: form.email, password: form.password });
      await session.save(token);
      onSignedIn(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.logo}>
          <Text style={styles.logoText}>OC</Text>
        </View>
        <Text style={styles.title}>One Collab</Text>
        <Text style={styles.subtitle}>
          Lock the deposit. Set the schedule. Scan in together. Get paid.
        </Text>

        <View style={{ marginTop: 32 }}>
          <ErrorBanner message={error} />
          {mode === "register" && (
            <Input
              label="Full name"
              placeholder="Ava Artist"
              autoCapitalize="words"
              value={form.name}
              onChangeText={(name) => setForm({ ...form, name })}
            />
          )}
          <Input
            label="Email"
            placeholder="you@example.com"
            keyboardType="email-address"
            value={form.email}
            onChangeText={(email) => setForm({ ...form, email })}
          />
          <Input
            label="Password"
            placeholder="••••••••"
            secureTextEntry
            value={form.password}
            onChangeText={(password) => setForm({ ...form, password })}
          />
          <Button
            title={mode === "register" ? "Create account" : "Log in"}
            onPress={submit}
            busy={busy}
          />
          <Text
            style={styles.switch}
            onPress={() => setMode(mode === "register" ? "login" : "register")}
          >
            {mode === "register" ? "Already have an account? Log in" : "New here? Create an account"}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", padding: 24 },
  logo: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: colors.accent,
    borderRadius: 16,
    height: 64,
    justifyContent: "center",
    width: 64,
  },
  logoText: { color: "#09090b", fontSize: 24, fontWeight: "900" },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: "800",
    marginTop: 16,
    textAlign: "center",
  },
  subtitle: { color: colors.muted, fontSize: 15, marginTop: 8, textAlign: "center" },
  switch: { color: colors.accent, marginTop: 18, textAlign: "center" },
});
