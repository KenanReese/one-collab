import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, session, type KycSubmission, type User } from "../api";
import { Button, ErrorBanner, Input } from "../components";
import { colors } from "../theme";

export function KycScreen({
  token,
  user,
  onUpdated,
  onSignedOut,
}: {
  token: string;
  user: User;
  onUpdated: (user: User) => void;
  onSignedOut: () => void;
}) {
  const [form, setForm] = useState<KycSubmission>({ legalName: "", dob: "", country: "US", idNumberLast4: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      const { user } = await api.submitKyc(token, form);
      onUpdated(user);
      Alert.alert("KYC submitted", "Your verification was submitted. You'll get access once status is verified.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit KYC.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await session.clear();
    onSignedOut();
  }

  const statusText =
    user.kycStatus === "rejected"
      ? "Rejected — resubmit required"
      : user.kycStatus === "pending"
      ? "Pending review"
      : "Not started";

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>KYC verification required</Text>
        <Text style={styles.subtitle}>You must be KYC verified before using One Collab.</Text>
        <View style={styles.statusBox}>
          <Text style={styles.statusLabel}>Status</Text>
          <Text style={styles.statusValue}>{statusText}</Text>
        </View>
        {user.kycStatus === "rejected" && (
          <Text style={styles.rejected}>Your previous verification failed. Please resubmit your details.</Text>
        )}
        <ErrorBanner message={error} />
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
        <View style={styles.row}>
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
              onChangeText={(idNumberLast4) => setForm({ ...form, idNumberLast4: idNumberLast4.replace(/\D/g, "").slice(0, 4) })}
            />
          </View>
        </View>
        <Button title="Submit KYC" onPress={submit} busy={busy} />
        <Button title="Log out" onPress={logout} variant="secondary" />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", padding: 24 },
  title: { color: colors.text, fontSize: 28, fontWeight: "800", textAlign: "center" },
  subtitle: { color: colors.muted, fontSize: 14, marginBottom: 16, marginTop: 8, textAlign: "center" },
  statusBox: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
    padding: 12,
  },
  statusLabel: { color: colors.muted, fontSize: 12, textTransform: "uppercase" },
  statusValue: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 4 },
  rejected: { color: "#fca5a5", fontSize: 12, marginBottom: 10 },
  row: { flexDirection: "row", gap: 10 },
});
