import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { Button, ErrorBanner, Input } from "../components";
import { colors } from "../theme";

export function NewCollabScreen({
  token,
  prefillEmail,
  onCreated,
  onBack,
}: {
  token: string;
  prefillEmail?: string;
  onCreated: (id: string) => void;
  onBack: () => void;
}) {
  const [form, setForm] = useState({
    payeeEmail: prefillEmail ?? "",
    title: "",
    description: "",
    amount: "",
    deposit: "",
    scheduledAt: "",
    location: "",
    workflow: "in_person" as "in_person" | "brand_deal",
    campaignBrief: "",
    contentPlatform: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const amount = parseFloat(form.amount);
    if (!form.payeeEmail || !form.title || !amount || !form.scheduledAt) {
      setError("Collaborator email, title, amount and date are required.");
      return;
    }
    const scheduled = new Date(form.scheduledAt);
    if (Number.isNaN(scheduled.getTime())) {
      setError("Enter the date as YYYY-MM-DD HH:MM (e.g. 2026-12-15 21:00).");
      return;
    }
    setBusy(true);
    try {
      const amountCents = Math.round(amount * 100);
      const depositCents = form.deposit ? Math.round(parseFloat(form.deposit) * 100) : amountCents;
      const { collab } = await api.createCollab(token, {
        payeeEmail: form.payeeEmail.trim(),
        title: form.title,
        description: form.description || undefined,
        amountCents,
        depositCents,
        scheduledAt: scheduled.toISOString(),
        location: form.location || undefined,
        workflow: form.workflow,
        campaignBrief: form.workflow === "brand_deal" ? form.campaignBrief || undefined : undefined,
        contentPlatform: form.workflow === "brand_deal" ? form.contentPlatform || undefined : undefined,
      });
      onCreated(collab.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create collab.");
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.back} onPress={onBack}>
          ‹ Back
        </Text>
        <Text style={styles.title}>Request collab</Text>
        <Text style={styles.subtitle}>
          Send your request first. If accepted, they send final terms back for you to approve and lock in escrow.
        </Text>

        <ErrorBanner message={error} />
        <Input
          label="Who are you requesting?"
          placeholder="artist@example.com"
          keyboardType="email-address"
          value={form.payeeEmail}
          onChangeText={(payeeEmail) => setForm({ ...form, payeeEmail })}
        />
        <Input
          label="Request title"
          placeholder={form.workflow === "brand_deal" ? "Instagram reel package for winter launch" : "Live set at Warehouse 9"}
          autoCapitalize="sentences"
          value={form.title}
          onChangeText={(title) => setForm({ ...form, title })}
        />
        <View style={{ marginBottom: 14 }}>
          <Text style={styles.label}>Collab type</Text>
          <View style={styles.typeRow}>
            <Button
              title="In-person"
              onPress={() => setForm({ ...form, workflow: "in_person" })}
              variant={form.workflow === "in_person" ? "primary" : "secondary"}
            />
            <Button
              title="Brand deal"
              onPress={() => setForm({ ...form, workflow: "brand_deal" })}
              variant={form.workflow === "brand_deal" ? "primary" : "secondary"}
            />
          </View>
        </View>
        <Input
          label="Suggested total amount (USD)"
          placeholder="300"
          keyboardType="decimal-pad"
          value={form.amount}
          onChangeText={(amount) => setForm({ ...form, amount })}
        />
        <Input
          label="Suggested deposit (USD, defaults to full amount)"
          placeholder="300"
          keyboardType="decimal-pad"
          value={form.deposit}
          onChangeText={(deposit) => setForm({ ...form, deposit })}
        />
        <Input
          label="Suggested schedule (YYYY-MM-DD HH:MM)"
          placeholder="2026-12-15 21:00"
          value={form.scheduledAt}
          onChangeText={(scheduledAt) => setForm({ ...form, scheduledAt })}
        />
        <Input
          label="Suggested location"
          placeholder={form.workflow === "brand_deal" ? "Remote / online" : "Warehouse 9, Detroit"}
          autoCapitalize="words"
          value={form.location}
          onChangeText={(location) => setForm({ ...form, location })}
        />
        {form.workflow === "brand_deal" && (
          <>
            <Input
              label="Campaign brief"
              placeholder="Product talking points, CTA, posting requirements…"
              autoCapitalize="sentences"
              multiline
              value={form.campaignBrief}
              onChangeText={(campaignBrief) => setForm({ ...form, campaignBrief })}
            />
            <Input
              label="Content platform"
              placeholder="Instagram, TikTok, YouTube…"
              autoCapitalize="words"
              value={form.contentPlatform}
              onChangeText={(contentPlatform) => setForm({ ...form, contentPlatform })}
            />
          </>
        )}
        <Input
          label="Request notes (optional)"
          placeholder="Set length, equipment, arrival time…"
          autoCapitalize="sentences"
          multiline
          value={form.description}
          onChangeText={(description) => setForm({ ...form, description })}
        />
        <Button title="Send request" onPress={submit} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 60, paddingTop: 64 },
  back: { color: colors.accent, fontSize: 16, marginBottom: 12 },
  title: { color: colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 14, marginBottom: 20, marginTop: 6 },
  label: { color: colors.muted, fontSize: 13, marginBottom: 8 },
  typeRow: { flexDirection: "row", gap: 10 },
});
