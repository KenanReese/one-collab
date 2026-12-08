import React, { useCallback, useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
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
  const [disputeReason, setDisputeReason] = useState("");
  const [showDisputeForm, setShowDisputeForm] = useState(false);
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

  async function openDispute() {
    if (!disputeReason.trim()) {
      setError("Describe what went wrong.");
      return;
    }
    setBusy(true);
    try {
      const { collab } = await api.openDispute(token, collabId, disputeReason.trim());
      setCollab(collab);
      setShowDisputeForm(false);
      setDisputeReason("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the dispute.");
    } finally {
      setBusy(false);
    }
  }

  async function withdrawDispute() {
    setBusy(true);
    try {
      const { collab } = await api.withdrawDispute(token, collabId);
      setCollab(collab);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not withdraw the dispute.");
    } finally {
      setBusy(false);
    }
  }

  async function resolveDispute(outcome: "refund" | "release") {
    setBusy(true);
    try {
      const { collab } = await api.resolveDispute(token, collabId, outcome);
      setCollab(collab);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resolve the dispute.");
    } finally {
      setBusy(false);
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
        {collab.role === "payer" ? `You are booking @${other.handle}` : `@${other.handle} is booking you`}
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
          <Text style={styles.hint}>Waiting for @{other.handle} to accept…</Text>
        )}
        {collab.status === "accepted" && collab.role === "payer" && (
          <Button title={`Lock ${money(collab.amountCents)} deposit`} onPress={fund} busy={busy} />
        )}
        {collab.status === "accepted" && collab.role === "payee" && (
          <Text style={styles.hint}>Waiting for @{other.handle} to lock the deposit…</Text>
        )}

        {collab.status === "funded" && (
          <Card style={{ borderColor: colors.accent }}>
            <Text style={styles.checkinTitle}>Meetup check-in</Text>
            <Text style={styles.hint}>
              {iCheckedIn && theyCheckedIn
                ? "Both checked in!"
                : iCheckedIn
                ? `You're checked in. Waiting on @${other.handle} to scan your QR.`
                : `Scan @${other.handle}'s QR code — and have them scan yours. When both land, the payment releases instantly.`}
            </Text>
            <View style={{ gap: 10, marginTop: 14 }}>
              {!theyCheckedIn && <Button title="Show my QR code" onPress={() => setShowQr(true)} variant="secondary" />}
              {!iCheckedIn && <Button title={`Scan @${other.handle}'s QR`} onPress={() => onScan(collab)} />}
            </View>
          </Card>
        )}

        {collab.status === "completed" && (
          <Card style={{ borderColor: colors.accent }}>
            <Text style={styles.checkinTitle}>Collab completed 🎉</Text>
            <Text style={styles.hint}>
              Both parties were present. {money(collab.amountCents - (collab.payment.feeCents ?? 0))} was released to{" "}
              @{collab.payee.handle}
              {collab.payment.releasedAt ? ` on ${new Date(collab.payment.releasedAt).toLocaleString()}` : ""}.
            </Text>
          </Card>
        )}

        {/* Dispute / no-show flow */}
        {collab.status === "disputed" && collab.dispute && (
          <Card style={{ borderColor: colors.danger }}>
            <Text style={[styles.checkinTitle, { color: colors.danger }]}>Dispute open ⚠️</Text>
            <Text style={styles.hint}>
              {collab.dispute.openedBy === (collab.role === "payer" ? collab.payer.id : collab.payee.id)
                ? "You reported:"
                : `@${other.handle} reported:`}{" "}
              “{collab.dispute.reason}”
            </Text>
            <Text style={[styles.hint, { marginTop: 8 }]}>
              Escrow is frozen. {money(collab.payment.heldCents)} stays locked until this is resolved.
            </Text>
            <View style={{ gap: 10, marginTop: 14 }}>
              {collab.dispute.openedBy === (collab.role === "payer" ? collab.payer.id : collab.payee.id) ? (
                <Button title="Withdraw dispute" onPress={withdrawDispute} variant="secondary" busy={busy} />
              ) : (
                <>
                  <Text style={styles.hint}>Resolve it by choosing where the money goes:</Text>
                  <Button
                    title={`Refund @${collab.payer.handle} (money back)`}
                    onPress={() => resolveDispute("refund")}
                    variant="secondary"
                    busy={busy}
                  />
                  <Button
                    title={`Release payment to @${collab.payee.handle}`}
                    onPress={() => resolveDispute("release")}
                    busy={busy}
                  />
                </>
              )}
            </View>
          </Card>
        )}

        {collab.status === "cancelled" && collab.dispute?.resolution === "refund" && (
          <Card>
            <Text style={styles.checkinTitle}>Dispute resolved</Text>
            <Text style={styles.hint}>The deposit was refunded to @{collab.payer.handle}.</Text>
          </Card>
        )}

        {collab.status === "funded" && !showDisputeForm && (
          <Button title="Report a problem / no-show" onPress={() => setShowDisputeForm(true)} variant="danger" />
        )}
        {collab.status === "funded" && showDisputeForm && (
          <Card style={{ borderColor: colors.danger }}>
            <Text style={styles.checkinTitle}>Report a problem</Text>
            <Text style={styles.hint}>
              This freezes the {money(collab.payment.heldCents)} in escrow until the dispute is resolved.
            </Text>
            <TextInput
              style={styles.disputeInput}
              placeholder="What went wrong? (e.g. they never showed up)"
              placeholderTextColor={colors.muted}
              value={disputeReason}
              onChangeText={setDisputeReason}
              multiline
            />
            <View style={{ gap: 10 }}>
              <Button title="Open dispute" onPress={openDispute} variant="danger" busy={busy} />
              <Button title="Never mind" onPress={() => setShowDisputeForm(false)} variant="secondary" />
            </View>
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
              Have @{other.handle} scan this inside their One Collab app.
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
  disputeInput: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 14,
    marginVertical: 12,
    minHeight: 70,
    paddingHorizontal: 12,
    paddingVertical: 10,
    textAlignVertical: "top",
  },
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
