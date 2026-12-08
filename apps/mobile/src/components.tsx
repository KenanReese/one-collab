import React from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from "react-native";
import { colors, statusColors } from "./theme";
import { absUrl } from "./api";

export function Avatar({
  user,
  size = 40,
}: {
  user: { name: string; avatarUrl?: string | null };
  size?: number;
}) {
  const url = absUrl(user.avatarUrl);
  if (url) {
    return <Image source={{ uri: url }} style={{ borderRadius: size / 2, height: size, width: size }} />;
  }
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.accentDark,
        borderRadius: size / 2,
        height: size,
        justifyContent: "center",
        width: size,
      }}
    >
      <Text style={{ color: colors.accent, fontSize: size * 0.42, fontWeight: "800" }}>
        {(user.name ?? "?").trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

export function OCLogo({ size = 36 }: { size?: number }) {
  const radius = Math.max(10, Math.round(size * 0.22));
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.accent,
        borderRadius: radius,
        height: size,
        justifyContent: "center",
        width: size,
      }}
    >
      <Text style={{ color: "#09090b", fontSize: Math.round(size * 0.44), fontWeight: "900" }}>OC</Text>
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = "primary",
  busy = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger";
  busy?: boolean;
  disabled?: boolean;
}) {
  const bg = variant === "primary" ? colors.accent : "transparent";
  const border = variant === "danger" ? colors.danger : variant === "secondary" ? colors.border : colors.accent;
  const fg = variant === "primary" ? "#09090b" : variant === "danger" ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: border, opacity: pressed || busy || disabled ? 0.6 : 1 },
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label: string }) {
  const { label, ...rest } = props;
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        {...rest}
        style={[styles.input, rest.style]}
      />
    </View>
  );
}

export function StatusChip({ status }: { status: string }) {
  const color = statusColors[status] ?? colors.muted;
  return (
    <View style={[styles.chip, { borderColor: color }]}>
      <Text style={[styles.chipText, { color }]}>{status.toUpperCase()}</Text>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorBanner}>
      <Text style={{ color: colors.danger, fontSize: 13 }}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  buttonText: { fontSize: 16, fontWeight: "700" },
  label: { color: colors.muted, fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  chip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipText: { fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  errorBanner: {
    backgroundColor: "rgba(248,113,113,0.1)",
    borderColor: "rgba(248,113,113,0.4)",
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
    padding: 12,
  },
});
