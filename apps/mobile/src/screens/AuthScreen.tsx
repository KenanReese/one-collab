import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, session, type User } from "../api";
import { Button, ErrorBanner, Input, OCLogo } from "../components";
import { colors } from "../theme";

export function AuthScreen({ onSignedIn }: { onSignedIn: (token: string, user: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    legalName: "",
    dob: "",
    country: "US",
    idNumberLast4: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (!form.email.trim() || !form.password.trim()) {
      setError("Enter your email and password.");
      return;
    }
    if (mode === "register") {
      if (!form.name.trim()) {
        setError("Enter your full name.");
        return;
      }
      if (!form.legalName.trim() || !form.dob.trim() || !form.country.trim() || form.idNumberLast4.trim().length !== 4) {
        setError("Complete all KYC fields to create your account.");
        return;
      }
    }
    setBusy(true);
    try {
      const { token, user } =
        mode === "register"
          ? await api.register({
              name: form.name,
              email: form.email,
              password: form.password,
              kyc: {
                legalName: form.legalName,
                dob: form.dob,
                country: form.country.toUpperCase(),
                idNumberLast4: form.idNumberLast4,
              },
            })
          : await api.login({ email: form.email, password: form.password });
      await session.save(token);
      onSignedIn(token, user);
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
          <OCLogo size={64} />
        </View>
        <Text style={styles.title}>One Collab</Text>
        <Text style={styles.subtitle}>
          {mode === "login"
            ? "Sign in to your account and keep collaborating."
            : "Create your account to lock deposits and collaborate safely."}
        </Text>

        <View style={{ marginTop: 32 }}>
          <View style={styles.modeRow}>
            <Pressable
              style={[styles.modeButton, mode === "login" && styles.modeButtonActive]}
              onPress={() => {
                setMode("login");
                setError(null);
              }}
            >
              <Text style={[styles.modeLabel, mode === "login" && styles.modeLabelActive]}>Sign in</Text>
            </Pressable>
            <Pressable
              style={[styles.modeButton, mode === "register" && styles.modeButtonActive]}
              onPress={() => {
                setMode("register");
                setError(null);
              }}
            >
              <Text style={[styles.modeLabel, mode === "register" && styles.modeLabelActive]}>Create account</Text>
            </Pressable>
          </View>
          <ErrorBanner message={error} />
          {mode === "register" && (
            <>
              <Input
                label="Full name"
                placeholder="Ava Artist"
                autoCapitalize="words"
                value={form.name}
                onChangeText={(name) => setForm({ ...form, name })}
              />
              <View style={styles.kycCard}>
                <Text style={styles.kycTitle}>KYC verification</Text>
                <Text style={styles.kycNote}>
                  Quick identity check for safer payouts and protected collaborations.
                </Text>
                <Input
                  label="Legal name (as on ID)"
                  placeholder="Ava Marie Artist"
                  autoCapitalize="words"
                  value={form.legalName}
                  onChangeText={(legalName) => setForm({ ...form, legalName })}
                />
                <Input
                  label="Date of birth (YYYY-MM-DD)"
                  placeholder="1997-08-22"
                  autoCapitalize="none"
                  value={form.dob}
                  onChangeText={(dob) => setForm({ ...form, dob })}
                />
                <View style={styles.kycRow}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="Country"
                      placeholder="US"
                      autoCapitalize="characters"
                      value={form.country}
                      onChangeText={(country) => setForm({ ...form, country: country.toUpperCase().slice(0, 2) })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input
                      label="ID last 4"
                      placeholder="1234"
                      keyboardType="number-pad"
                      value={form.idNumberLast4}
                      onChangeText={(idNumberLast4) =>
                        setForm({ ...form, idNumberLast4: idNumberLast4.replace(/\D/g, "").slice(0, 4) })
                      }
                    />
                  </View>
                </View>
              </View>
            </>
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
  logo: { alignItems: "center", alignSelf: "center" },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: "800",
    marginTop: 16,
    textAlign: "center",
  },
  subtitle: { color: colors.muted, fontSize: 15, marginTop: 8, textAlign: "center" },
  modeRow: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 14,
    padding: 4,
  },
  modeButton: {
    alignItems: "center",
    borderRadius: 8,
    flex: 1,
    paddingVertical: 10,
  },
  modeButtonActive: {
    backgroundColor: colors.accent,
  },
  modeLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700",
  },
  modeLabelActive: {
    color: "#09090b",
  },
  kycCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 8,
    marginTop: 6,
    padding: 12,
  },
  kycTitle: { color: colors.text, fontSize: 13, fontWeight: "800", marginBottom: 4, textTransform: "uppercase" },
  kycNote: { color: colors.muted, fontSize: 12, marginBottom: 10 },
  kycRow: { flexDirection: "row", gap: 10 },
  switch: { color: colors.accent, marginTop: 18, textAlign: "center" },
});
