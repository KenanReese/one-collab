import React, { useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import QRCode from "react-native-qrcode-svg";
import { Image } from "react-native";
import { api, money, type OCEvent, type PublicUser } from "../api";
import { Button, Card, ErrorBanner, Input } from "../components";
import { colors } from "../theme";

export function CreateEventScreen({
  token,
  onCreated,
  onBack,
}: {
  token: string;
  onCreated: () => void;
  onBack: () => void;
}) {
  const [form, setForm] = useState({
    title: "",
    description: "",
    startsAt: "",
    location: "",
    price: "",
    gatePrice: "",
    capacity: "",
  });
  const [flyer, setFlyer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pickFlyer() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [4, 5],
      quality: 0.7,
      base64: true,
    });
    if (!result.canceled && result.assets[0]?.base64) {
      setFlyer(`data:image/jpeg;base64,${result.assets[0].base64}`);
    }
  }

  async function submit() {
    setError(null);
    const price = parseFloat(form.price);
    if (!form.title || !price || !form.startsAt) {
      setError("Title, presale price and date are required.");
      return;
    }
    const starts = new Date(form.startsAt);
    if (Number.isNaN(starts.getTime())) {
      setError("Enter the date as YYYY-MM-DD HH:MM (e.g. 2026-12-31 21:00).");
      return;
    }
    setBusy(true);
    try {
      await api.createEvent(token, {
        title: form.title,
        description: form.description || undefined,
        imageBase64: flyer ?? undefined,
        startsAt: starts.toISOString(),
        location: form.location || undefined,
        priceCents: Math.round(price * 100),
        gatePriceCents: form.gatePrice ? Math.round(parseFloat(form.gatePrice) * 100) : null,
        capacity: form.capacity ? parseInt(form.capacity, 10) : null,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the event.");
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ backgroundColor: colors.bg, flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.back} onPress={onBack}>
          ‹ Back
        </Text>
        <Text style={styles.title}>Host an event</Text>
        <Text style={styles.subtitle}>
          Sell presale tickets in-app. Fans show their QR ticket at the door — you scan them in.
        </Text>

        <ErrorBanner message={error} />

        <View style={{ marginBottom: 14 }}>
          <Button
            title={flyer ? "Change flyer" : "Add event flyer"}
            onPress={pickFlyer}
            variant="secondary"
          />
          {flyer && <Image source={{ uri: flyer }} style={styles.flyerPreview} />}
        </View>

        <Input
          label="Event title"
          placeholder="Warehouse 9: NYE Party"
          autoCapitalize="words"
          value={form.title}
          onChangeText={(title) => setForm({ ...form, title })}
        />
        <Input
          label="Presale price in OC (USD)"
          placeholder="25"
          keyboardType="decimal-pad"
          value={form.price}
          onChangeText={(price) => setForm({ ...form, price })}
        />
        <Input
          label="Price at the gate (USD, optional — shown for comparison)"
          placeholder="30"
          keyboardType="decimal-pad"
          value={form.gatePrice}
          onChangeText={(gatePrice) => setForm({ ...form, gatePrice })}
        />
        <Input
          label="When (YYYY-MM-DD HH:MM)"
          placeholder="2026-12-31 21:00"
          value={form.startsAt}
          onChangeText={(startsAt) => setForm({ ...form, startsAt })}
        />
        <Input
          label="Location"
          placeholder="Warehouse 9, Detroit"
          autoCapitalize="words"
          value={form.location}
          onChangeText={(location) => setForm({ ...form, location })}
        />
        <Input
          label="Capacity (optional)"
          placeholder="200"
          keyboardType="number-pad"
          value={form.capacity}
          onChangeText={(capacity) => setForm({ ...form, capacity })}
        />
        <Input
          label="Details (optional)"
          placeholder="Lineup, dress code, age limit…"
          autoCapitalize="sentences"
          multiline
          value={form.description}
          onChangeText={(description) => setForm({ ...form, description })}
        />
        <Button title="Publish event" onPress={submit} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function TicketQrModal({ event, onClose }: { event: OCEvent; onClose: () => void }) {
  const ticket = event.myTicket;
  if (!ticket?.qrToken) return null;
  const payload = JSON.stringify({ eventId: event.id, token: ticket.qrToken });
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.ticketTitle}>🎟️ {event.title}</Text>
          <Text style={styles.ticketSub}>
            {new Date(event.startsAt).toLocaleString()}
            {event.location ? ` · ${event.location}` : ""}
          </Text>
          {ticket.status === "redeemed" ? (
            <View style={styles.redeemedBox}>
              <Text style={{ color: colors.accent, fontSize: 40 }}>✓</Text>
              <Text style={{ color: colors.text, fontWeight: "700" }}>Scanned in</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {ticket.redeemedAt ? new Date(ticket.redeemedAt).toLocaleString() : ""}
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.qrBox}>
                <QRCode value={payload} size={210} backgroundColor="#ffffff" color="#09090b" />
              </View>
              <Text style={[styles.ticketSub, { textAlign: "center" }]}>
                Paid {money(ticket.priceCents)} · show this at the door
              </Text>
            </>
          )}
          <View style={{ marginTop: 16 }}>
            <Button title="Done" onPress={onClose} variant="secondary" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function TicketScanScreen({
  token,
  event,
  onBack,
}: {
  token: string;
  event: OCEvent;
  onBack: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const [lastIn, setLastIn] = useState<PublicUser | null>(null);
  const [count, setCount] = useState(0);
  const scanning = useRef(true);
  const insets = useSafeAreaInsets();

  async function handleScan(data: string) {
    if (!scanning.current) return;
    scanning.current = false;
    try {
      let payload: { eventId?: string; token?: string } = {};
      try {
        payload = JSON.parse(data);
      } catch {
        payload = { token: data };
      }
      if (payload.eventId && payload.eventId !== event.id) {
        throw new Error("That ticket is for a different event.");
      }
      if (!payload.token) throw new Error("That's not a One Collab ticket.");
      const { attendee } = await api.redeemTicket(token, event.id, payload.token);
      setLastIn(attendee);
      setCount((n) => n + 1);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed.");
      setLastIn(null);
    }
    setTimeout(() => {
      scanning.current = true;
    }, 2000);
  }

  if (!permission?.granted) {
    return (
      <View style={[styles.scanContainer, { justifyContent: "center", padding: 24 }]}>
        <Text style={styles.title}>Camera access needed</Text>
        <Text style={styles.subtitle}>Scan attendees' ticket QR codes at the door.</Text>
        <View style={{ gap: 10, marginTop: 24, width: "100%" }}>
          <Button title="Grant camera access" onPress={requestPermission} />
          <Button title="Back" onPress={onBack} variant="secondary" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.scanContainer}>
      <CameraView
        style={StyleSheet.absoluteFill}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => handleScan(data)}
      />
      <View style={[styles.scanOverlay, { paddingBottom: 24 + insets.bottom }]}>
        <Text style={styles.scanHint}>
          Door scan · {event.title} · {count} in
        </Text>
        <View style={styles.frame} />
        <View style={{ width: "100%" }}>
          {lastIn && (
            <Card style={{ borderColor: colors.accent, marginBottom: 10 }}>
              <Text style={{ color: colors.accent, fontSize: 16, fontWeight: "800" }}>
                ✓ @{lastIn.handle} is in
              </Text>
            </Card>
          )}
          <ErrorBanner message={error} />
          <Button title="Done scanning" onPress={onBack} variant="secondary" />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 60, paddingTop: 64 },
  back: { color: colors.accent, fontSize: 16, marginBottom: 12 },
  title: { color: colors.text, fontSize: 28, fontWeight: "800", textAlign: "left" },
  subtitle: { color: colors.muted, fontSize: 14, marginBottom: 20, marginTop: 6 },
  flyerPreview: { aspectRatio: 4 / 5, borderRadius: 14, marginTop: 10, width: "60%" },
  modalBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.85)",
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
  ticketTitle: { color: colors.text, fontSize: 19, fontWeight: "800" },
  ticketSub: { color: colors.muted, fontSize: 13, marginTop: 4 },
  qrBox: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    marginVertical: 18,
    padding: 14,
  },
  redeemedBox: { alignItems: "center", gap: 4, paddingVertical: 30 },
  scanContainer: { alignItems: "center", backgroundColor: colors.bg, flex: 1 },
  scanOverlay: {
    alignItems: "center",
    flex: 1,
    justifyContent: "space-between",
    padding: 24,
    paddingTop: 70,
    width: "100%",
  },
  scanHint: {
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 999,
    color: colors.text,
    fontSize: 14,
    overflow: "hidden",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  frame: { borderColor: colors.accent, borderRadius: 24, borderWidth: 3, height: 230, width: 230 },
});
