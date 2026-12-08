import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Collab } from "../api";
import { Button, ErrorBanner } from "../components";
import { colors } from "../theme";

export function ScanScreen({
  token,
  collab,
  onDone,
  onBack,
}: {
  token: string;
  collab: Collab;
  onDone: (updated: Collab) => void;
  onBack: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<Collab | null>(null);
  const scanning = useRef(true);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  async function handleScan(data: string) {
    if (!scanning.current) return;
    scanning.current = false;
    try {
      let payload: { collabId?: string; token?: string } = {};
      try {
        payload = JSON.parse(data);
      } catch {
        payload = { collabId: collab.id, token: data };
      }
      if (payload.collabId && payload.collabId !== collab.id) {
        throw new Error("That QR code belongs to a different collab.");
      }
      if (!payload.token) throw new Error("That QR code isn't a One Collab check-in code.");
      const { collab: updated } = await api.checkin(token, collab.id, payload.token);
      setSuccess(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check-in failed.");
      // Allow retry after a beat.
      setTimeout(() => {
        setError(null);
        scanning.current = true;
      }, 2500);
    }
  }

  const other = collab.role === "payer" ? collab.payee : collab.payer;

  if (success) {
    const completed = success.status === "completed";
    return (
      <View style={[styles.container, { justifyContent: "center", padding: 24 }]}>
        <Text style={styles.bigEmoji}>{completed ? "🎉" : "✅"}</Text>
        <Text style={styles.title}>{completed ? "Payment released!" : "You're checked in"}</Text>
        <Text style={styles.subtitle}>
          {completed
            ? `Both parties are present. The payment has been sent to @${success.payee.handle}.`
            : `Now have @${other.handle} scan your QR code to release the payment.`}
        </Text>
        <View style={{ marginTop: 24, width: "100%" }}>
          <Button title="Back to collab" onPress={() => onDone(success)} />
        </View>
      </View>
    );
  }

  if (!permission?.granted) {
    return (
      <View style={[styles.container, { justifyContent: "center", padding: 24 }]}>
        <Text style={styles.title}>Camera access needed</Text>
        <Text style={styles.subtitle}>
          One Collab uses your camera to scan the other collaborator's check-in QR code.
        </Text>
        <View style={{ gap: 10, marginTop: 24, width: "100%" }}>
          <Button title="Grant camera access" onPress={requestPermission} />
          <Button title="Back" onPress={onBack} variant="secondary" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => handleScan(data)}
      />
      <View style={[styles.overlay, { paddingBottom: 24 + insets.bottom }]}>
        <Text style={styles.scanHint}>Point at @{other.handle}'s QR code</Text>
        <View style={styles.frame} />
        <View style={{ width: "100%" }}>
          <ErrorBanner message={error} />
          <Button title="Cancel" onPress={onBack} variant="secondary" />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", backgroundColor: colors.bg, flex: 1 },
  overlay: {
    alignItems: "center",
    flex: 1,
    justifyContent: "space-between",
    padding: 24,
    paddingTop: 80,
    width: "100%",
  },
  scanHint: {
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 999,
    color: colors.text,
    fontSize: 15,
    overflow: "hidden",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  frame: {
    borderColor: colors.accent,
    borderRadius: 24,
    borderWidth: 3,
    height: 240,
    width: 240,
  },
  bigEmoji: { fontSize: 56, textAlign: "center" },
  title: { color: colors.text, fontSize: 24, fontWeight: "800", marginTop: 12, textAlign: "center" },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: 8, textAlign: "center" },
});
