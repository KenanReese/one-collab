import React, { useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { Button, Card, ErrorBanner } from "../components";
import { colors } from "../theme";

/**
 * Center "+" destination: share a post or host an event.
 */
export function CreateScreen({
  token,
  onBack,
  onHostEvent,
  onPosted,
}: {
  token: string;
  onBack: () => void;
  onHostEvent: () => void;
  onPosted: () => void;
}) {
  const [image, setImage] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pickImage() {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Photo library access is needed to share a post.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });
    if (!result.canceled && result.assets[0]?.base64) {
      setImage(`data:image/jpeg;base64,${result.assets[0].base64}`);
    }
  }

  async function share() {
    if (!image) return;
    setBusy(true);
    try {
      await api.createPost(token, { imageBase64: image, caption });
      onPosted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share the post.");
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
        <Text style={styles.title}>Create</Text>

        <ErrorBanner message={error} />

        {!image ? (
          <View style={{ gap: 14, marginTop: 10 }}>
            <Pressable onPress={pickImage}>
              <Card style={styles.option}>
                <View style={styles.optionIcon}>
                  <Ionicons name="images-outline" size={26} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Share a post</Text>
                  <Text style={styles.optionSub}>
                    Show your work in the feed — clients book who they can see.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </Card>
            </Pressable>

            <Pressable onPress={onHostEvent}>
              <Card style={styles.option}>
                <View style={styles.optionIcon}>
                  <Ionicons name="ticket-outline" size={26} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Host an event</Text>
                  <Text style={styles.optionSub}>
                    Sell presale tickets in-app and scan fans in at the door.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </Card>
            </Pressable>
          </View>
        ) : (
          <View style={{ marginTop: 10 }}>
            <Image source={{ uri: image }} style={styles.preview} />
            <Pressable onPress={pickImage}>
              <Text style={styles.changeLink}>Choose a different photo</Text>
            </Pressable>
            <TextInput
              style={styles.captionInput}
              placeholder="Write a caption…"
              placeholderTextColor={colors.muted}
              value={caption}
              onChangeText={setCaption}
              multiline
            />
            <View style={{ gap: 10 }}>
              <Button title="Share post" onPress={share} busy={busy} />
              <Button title="Cancel" onPress={() => setImage(null)} variant="secondary" />
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 60, paddingTop: 64 },
  back: { color: colors.accent, fontSize: 16, marginBottom: 12 },
  title: { color: colors.text, fontSize: 28, fontWeight: "800", marginBottom: 14 },
  option: { alignItems: "center", flexDirection: "row", gap: 14, padding: 18 },
  optionIcon: {
    alignItems: "center",
    backgroundColor: colors.accentDark,
    borderRadius: 14,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  optionTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  optionSub: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 3 },
  preview: { aspectRatio: 1, borderRadius: 16, width: "100%" },
  changeLink: { color: colors.accent, fontSize: 14, marginBottom: 12, marginTop: 10 },
  captionInput: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    marginBottom: 14,
    minHeight: 70,
    paddingHorizontal: 14,
    paddingVertical: 10,
    textAlignVertical: "top",
  },
});
