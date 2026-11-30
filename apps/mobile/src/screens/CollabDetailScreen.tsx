import React, { useCallback, useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useStripe } from "@stripe/stripe-react-native";
import * as WebBrowser from "expo-web-browser";
import { api, money, type Collab, type PayoutStatus } from "../api";
import { Button, Card, ErrorBanner, StatusChip } from "../components";
import { colors } from "../theme";

export function CollabDetailScreen({
  token,
  collabId,
  onBack,
  onScan,
}: {
  token: string;
  collabId: string;
  onBack: () => void;
  onScan: (collab: Collab) => void;
}) {
  const [collab, setCollab] = useState<Collab | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [payoutStatus, setPayoutStatus] = useState<PayoutStatus | null>(null);
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  const refresh = useCallback(async () => {
    try {
      const { collab } = await api.collab(token, collabId);
      setCollab(collab);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load collab.");
    }
  }, [token, collabId]);

  useEffect(() => {
    refresh();
    api.payoutStatus(token).then(setPayoutStatus).catch(() => null);
    // Poll while waiting for the other party's check-in so the payout shows up live.
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [refresh, token]);

  async function act(action: "accept" | "cancel") {
    setError(null);
    setBusy(true);
    try {
      const { collab } = await api.action(token, collabId, action);
      setCollab(collab);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function fund() {
    setError(null);
    setBusy(true);
    try {
      const result = await api.fund(token, collabId);
      if (result.funded) {
        setCollab(result.collab);
        return;
      }
      if (!result.clientSecret) throw new Error("Payment could not be started.");
      // Real card entry, fully in-app via Stripe PaymentSheet.
      const init = await initPaymentSheet({
        paymentIntentClientSecret: result.clientSecret,
        merchantDisplayName: "One Collab",
        style: "alwaysDark",
      });
      if (init.error) throw new Error(init.error.message);
      const sheet = await presentPaymentSheet();
      if (sheet.error) {
        if (sheet.error.code !== "Canceled") throw new Error(sheet.error.message);
        return;
      }
      const confirmed = await api.fundConfirm(token, collabId);
      setCollab(confirmed.collab);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed.");
    } finally {
      setBusy(false);
    }
  }

  async function setUpPayouts() {
    setError(null);
    try {
      const { url } = await api.connectPayouts(token);
      await WebBrowser.openBrowserAsync(url);
      const status = await api.payoutStatus(token);
      setPayoutStatus(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start payout setup.");
    }
  }

  if (!collab) {
    return (
      <View style={[styles.container, { justifyContent: "center" }]}>
        <ErrorBanner message={error} />
        <Text style={{ color: colors.muted, textAlign: "center" }}>Loading…</Text>
        <Text style={styles.back} onPress={onBack}>
          ‹ Back
        </Text>
      </View>
    );
  }

  const other = collab.role === "payer" ? collab.payee : collab.payer;
  const iCheckedIn = Boolean(collab.checkins[collab.role]);
  const theyCheckedIn = Boolean(collab.checkins[collab.role === "payer" ? "payee" : "payer"]);
  const qrPayload = JSON.stringify({ collabId: collab.id, token: collab.myCheckinToken });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={styles.container}>
      <Text style={styles.back} onPress={onBack}>
        ‹ Back
      </Text>

      <View style={styles.titleRow}>
        <Text style={styles.title}>{collab.title}</Text>
        <StatusChip status={collab.status} />
      </View>
      <Text style={styles.sub}>
        {collab.role === "payer" ? `You are booking ${other.name}` : `${other.name} is booking you`}
      </Text>

      <Card style={{ marginTop: 16 }}>
        <Row label="Total" value={money(collab.amountCents)} accent />
        <Row label="In escrow" value={money(collab.payment.heldCents)} />
        <Row label="When" value={new Date(collab.scheduledAt).toLocaleString()} />
        {!!collab.location && <Row label="Where" value={collab.location} />}
        {!!collab.description && <Row label="Details" value={collab.description} />}
      </Card>

      <ErrorBanner message={error} />

      {/* Lifecycle actions */}
      <View style={{ gap: 10, marginTop: 16 }}>
        {collab.status === "proposed" && collab.role === "payee" && (
          <>
            {payoutStatus && !payoutStatus.payoutsEnabled && (
              <Card style={{ borderColor: colors.warning }}>
                <Text style={styles.checkinTitle}>Set up payouts first</Text>
                <Text style={styles.hint}>
                  Connect your bank details (~2 minutes) so the payment has somewhere to land when you scan in.
                </Text>
                <View style={{ marginTop: 12 }}>
                  <Button title="Set up payouts" onPress={setUpPayouts} variant="secondary" />
                </View>
              </Card>
            )}
            <Button title="Accept collab" onPress={() => act("accept")} busy={busy} />
          </>
        )}
        {collab.status === "proposed" && collab.role === "payer" && (
          <Text style={styles.hint}>Waiting for {other.name} to accept…</Text>
        )}
        {collab.status === "accepted" && collab.role === "payer" && (
          <Button title={`Lock ${money(collab.amountCents)} deposit`} onPress={fund} busy={busy} />
        )}
        {collab.status === "accepted" && collab.role === "payee" && (
          <Text style={styles.hint}>Waiting for {other.name} to lock the deposit…</Text>
        )}

        {collab.status === "funded" && (
          <Card style={{ borderColor: colors.accent }}>
            <Text style={styles.checkinTitle}>Meetup check-in</Text>
            <Text style={styles.hint}>
              {iCheckedIn && theyCheckedIn
                ? "Both checked in!"
                : iCheckedIn
                ? `You're checked in. Waiting on ${other.name} to scan your QR.`
                : `Scan ${other.name}'s QR code — and have them scan yours. When both land, the payment releases instantly.`}
            </Text>
            <View style={{ gap: 10, marginTop: 14 }}>
              {!theyCheckedIn && <Button title="Show my QR code" onPress={() => setShowQr(true)} variant="secondary" />}
              {!iCheckedIn && <Button title={`Scan ${other.name}'s QR`} onPress={() => onScan(collab)} />}
            </View>
          </Card>
        )}

        {collab.status === "completed" && (
          <Card style={{ borderColor: colors.accent }}>
            <Text style={styles.checkinTitle}>Collab completed 🎉</Text>
            <Text style={styles.hint}>
              Both parties were present. {money(collab.amountCents - (collab.payment.feeCents ?? 0))} was released to{" "}
              {collab.payee.name}
              {collab.payment.releasedAt ? ` on ${new Date(collab.payment.releasedAt).toLocaleString()}` : ""}.
            </Text>
          </Card>
        )}

        {["proposed", "accepted", "funded"].includes(collab.status) && (
          <Button title="Cancel collab" onPress={() => act("cancel")} variant="danger" busy={busy} />
        )}
      </View>

      {/* Timeline */}
      <Text style={styles.sectionTitle}>Activity</Text>
      <Card>
        {collab.history.map((h, i) => (
          <View key={i} style={[styles.historyRow, i > 0 && { borderTopColor: colors.border, borderTopWidth: 1 }]}>
            <Text style={{ color: colors.text, fontSize: 14 }}>{h.note}</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
              {new Date(h.at).toLocaleString()}
            </Text>
          </View>
        ))}
      </Card>

      {/* QR modal */}
      <Modal visible={showQr} transparent animationType="fade" onRequestClose={() => setShowQr(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.checkinTitle}>Your check-in code</Text>
            <Text style={[styles.hint, { textAlign: "center" }]}>
              Have {other.name} scan this inside their One Collab app.
            </Text>
            <View style={styles.qrBox}>
              <QRCode value={qrPayload} size={220} backgroundColor="#ffffff" color="#09090b" />
            </View>
            <Button title="Done" onPress={() => setShowQr(false)} variant="secondary" />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function Row({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={{ color: colors.muted, fontSize: 14 }}>{label}</Text>
      <Text
        style={{
          color: accent ? colors.accent : colors.text,
          flexShrink: 1,
          fontSize: 14,
          fontWeight: accent ? "800" : "500",
          textAlign: "right",
        }}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 60, paddingTop: 64 },
  back: { color: colors.accent, fontSize: 16, marginBottom: 12 },
  titleRow: { alignItems: "center", flexDirection: "row", gap: 10, justifyContent: "space-between" },
  title: { color: colors.text, flex: 1, fontSize: 24, fontWeight: "800" },
  sub: { color: colors.muted, fontSize: 14, marginTop: 4 },
  row: { flexDirection: "row", gap: 16, justifyContent: "space-between", paddingVertical: 6 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  checkinTitle: { color: colors.text, fontSize: 17, fontWeight: "700", marginBottom: 6 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700", marginBottom: 10, marginTop: 24 },
  historyRow: { paddingVertical: 10 },
  modalBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.8)",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    width: "100%",
  },
  qrBox: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    marginVertical: 20,
    padding: 16,
  },
});
