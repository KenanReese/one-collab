import React, { useState } from "react";
import {
  Dimensions,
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
import { api, type StorySticker, type TextLayer } from "../api";
import { Button, Card, ErrorBanner } from "../components";
import {
  OVERLAY_EMOJIS,
  DraggableSticker,
  TextEditorModal,
  TransformableText,
} from "../overlays";
import { colors } from "../theme";

const CANVAS_W = Dimensions.get("window").width - 40;

/**
 * Center "+" destination: share a post (with the full creative studio —
 * stickers + styled text layers) or host an event.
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
  const [stickers, setStickers] = useState<StorySticker[]>([]);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);
  const [textLayers, setTextLayers] = useState<TextLayer[]>([]);
  const [editingText, setEditingText] = useState<number | "new" | null>(null);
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
      setStickers([]);
      setTextLayers([]);
    }
  }

  function placeSticker(e: { nativeEvent: { locationX: number; locationY: number } }) {
    if (!selectedEmoji) return;
    const x = Math.min(Math.max(e.nativeEvent.locationX / CANVAS_W, 0.05), 0.95);
    const y = Math.min(Math.max(e.nativeEvent.locationY / CANVAS_W, 0.05), 0.95);
    setStickers((prev) => [...prev.slice(-19), { emoji: selectedEmoji, x, y }]);
  }

  async function share() {
    if (!image) return;
    setBusy(true);
    try {
      await api.createPost(token, { imageBase64: image, caption, stickers, textLayers });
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
                    Show your work in the feed — add stickers and styled text.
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
            <Pressable
              style={styles.canvas}
              onPress={placeSticker}
            >
              <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              {stickers.map((s, i) => (
                <DraggableSticker
                  key={i}
                  sticker={s}
                  containerW={CANVAS_W}
                  containerH={CANVAS_W}
                  onMove={(x, y) =>
                    setStickers((prev) => prev.map((st, j) => (j === i ? { ...st, x, y } : st)))
                  }
                  onRemove={() => setStickers((prev) => prev.filter((_, j) => j !== i))}
                />
              ))}
              {textLayers.map((layer, i) => (
                <TransformableText
                  key={i}
                  layer={layer}
                  containerW={CANVAS_W}
                  containerH={CANVAS_W}
                  onChange={(patch) =>
                    setTextLayers((prev) => prev.map((l, j) => (j === i ? { ...l, ...patch } : l)))
                  }
                  onTap={() => setEditingText(i)}
                />
              ))}
              {selectedEmoji && (
                <View style={styles.placeHint}>
                  <Text style={{ color: colors.text, fontSize: 11 }}>
                    Tap to place {selectedEmoji} · drag to move · hold to remove
                  </Text>
                </View>
              )}
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
              style={{ marginTop: 12 }}
            >
              {OVERLAY_EMOJIS.map((e) => (
                <Pressable
                  key={e}
                  style={[styles.emojiBtn, selectedEmoji === e && styles.emojiBtnActive]}
                  onPress={() => setSelectedEmoji(selectedEmoji === e ? null : e)}
                >
                  <Text style={{ fontSize: 22 }}>{e}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Pressable style={styles.addTextBtn} onPress={() => setEditingText("new")}>
              <Text style={{ color: colors.text, fontSize: 14 }}>
                Aa Add text{textLayers.length > 0 ? ` (${textLayers.length})` : ""}
              </Text>
            </Pressable>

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

      {editingText !== null && (
        <TextEditorModal
          initial={
            editingText === "new"
              ? { draft: "", style: "classic" }
              : { draft: textLayers[editingText].text, style: textLayers[editingText].style }
          }
          canRemove={editingText !== "new"}
          onClose={() => setEditingText(null)}
          onRemove={() => {
            if (editingText !== "new") {
              setTextLayers((prev) => prev.filter((_, i) => i !== editingText));
            }
            setEditingText(null);
          }}
          onDone={(text, style) => {
            if (!text) {
              if (editingText !== "new") {
                setTextLayers((prev) => prev.filter((_, i) => i !== editingText));
              }
            } else if (editingText === "new") {
              setTextLayers((prev) => [
                ...prev.slice(-7),
                { text, style, x: 0.1, y: 0.3 + prev.length * 0.1, scale: 1, rotate: 0 },
              ]);
            } else {
              setTextLayers((prev) => prev.map((l, i) => (i === editingText ? { ...l, text, style } : l)));
            }
            setEditingText(null);
          }}
        />
      )}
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
  canvas: {
    borderRadius: 16,
    height: CANVAS_W,
    overflow: "hidden",
    width: CANVAS_W,
  },
  placeHint: {
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 999,
    bottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    position: "absolute",
  },
  emojiBtn: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  emojiBtnActive: { borderColor: colors.accent, borderWidth: 2 },
  addTextBtn: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderStyle: "dashed",
    borderWidth: 1,
    marginTop: 10,
    paddingVertical: 11,
  },
  changeLink: { color: colors.accent, fontSize: 14, marginBottom: 12, marginTop: 10 },
  captionInput: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    marginBottom: 14,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 10,
    textAlignVertical: "top",
  },
});
