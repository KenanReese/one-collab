import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useVideoPlayer, VideoView } from "expo-video";
import { absUrl, api, type Story, type StoryGroup, type StorySticker, type PublicUser } from "../api";
import { Avatar, Button, ErrorBanner } from "../components";
import { colors } from "../theme";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");
const EMOJIS = ["🔥", "❤️", "🎉", "😂", "🎤", "🎧", "💯", "👀", "✨", "🙌", "📸", "💃", "🕺", "🎟️", "💸", "⭐"];

export type CapturedMedia = { base64DataUrl: string; mediaType: "image" | "video"; previewUri: string };

/** Open the camera to capture a photo or short video for a story. */
export async function captureStoryMedia(): Promise<CapturedMedia | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images", "videos"],
    videoMaxDuration: 15,
    quality: 0.6,
    base64: true,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  if (asset.type === "video") {
    const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
    const mime = asset.uri.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4";
    return { base64DataUrl: `data:${mime};base64,${base64}`, mediaType: "video", previewUri: asset.uri };
  }
  return {
    base64DataUrl: `data:image/jpeg;base64,${asset.base64}`,
    mediaType: "image",
    previewUri: asset.uri,
  };
}

// ---------- stories row ----------

export function StoriesRow({
  token,
  me,
  onChanged,
}: {
  token: string;
  me: { id: string; name: string; avatarUrl?: string | null };
  onChanged?: () => void;
}) {
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [compose, setCompose] = useState<CapturedMedia | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { groups } = await api.stories(token);
      setGroups(groups);
    } catch {
      // stories are non-critical
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function startCapture() {
    setError(null);
    try {
      const media = await captureStoryMedia();
      if (media) setCompose(media);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the camera.");
    }
  }

  return (
    <View style={{ marginBottom: 14 }}>
      <ErrorBanner message={error} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
        {/* Own bubble with + */}
        <Pressable style={styles.bubbleWrap} onPress={startCapture}>
          <View style={styles.bubble}>
            <Avatar user={me} size={58} />
            <View style={styles.plusBadge}>
              <Text style={{ color: "#09090b", fontSize: 14, fontWeight: "900", lineHeight: 16 }}>+</Text>
            </View>
          </View>
          <Text style={styles.bubbleLabel} numberOfLines={1}>
            Your story
          </Text>
        </Pressable>

        {groups.map((g, i) => (
          <Pressable key={g.user.id} style={styles.bubbleWrap} onPress={() => setViewerIndex(i)}>
            <View style={[styles.bubble, styles.bubbleRing]}>
              <Avatar user={g.user} size={54} />
            </View>
            <Text style={styles.bubbleLabel} numberOfLines={1}>
              {g.user.id === me.id ? "You" : g.user.name.split(" ")[0]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {compose && (
        <StoryComposer
          token={token}
          media={compose}
          onClose={() => setCompose(null)}
          onPosted={() => {
            setCompose(null);
            refresh();
            onChanged?.();
          }}
        />
      )}

      {viewerIndex !== null && groups[viewerIndex] && (
        <StoryViewer
          token={token}
          groups={groups}
          startGroup={viewerIndex}
          onClose={() => {
            setViewerIndex(null);
            refresh();
          }}
        />
      )}
    </View>
  );
}

// ---------- composer ----------

function StoryComposer({
  token,
  media,
  onClose,
  onPosted,
}: {
  token: string;
  media: CapturedMedia;
  onClose: () => void;
  onPosted: () => void;
}) {
  const [stickers, setStickers] = useState<StorySticker[]>([]);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [music, setMusic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const player = useVideoPlayer(media.mediaType === "video" ? media.previewUri : null, (p) => {
    p.loop = true;
    p.muted = false;
    p.play();
  });

  function placeSticker(e: { nativeEvent: { locationX: number; locationY: number } }) {
    if (!selectedEmoji) return;
    const x = Math.min(Math.max(e.nativeEvent.locationX / SCREEN_W, 0.05), 0.95);
    const y = Math.min(Math.max(e.nativeEvent.locationY / (SCREEN_H * 0.62), 0.05), 0.95);
    setStickers((prev) => [...prev.slice(-19), { emoji: selectedEmoji, x, y }]);
  }

  async function post() {
    setBusy(true);
    setError(null);
    try {
      await api.createStory(token, {
        mediaBase64: media.base64DataUrl,
        caption,
        stickers,
        music: music.trim() || undefined,
      });
      onPosted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post your story.");
      setBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.composeRoot}>
        <Pressable style={styles.composeMedia} onPress={placeSticker}>
          {media.mediaType === "video" ? (
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
          ) : (
            <Image source={{ uri: media.previewUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          )}
          {stickers.map((s, i) => (
            <Pressable
              key={i}
              style={{ left: `${s.x * 100}%`, position: "absolute", top: `${s.y * 100}%` }}
              onPress={() => setStickers((prev) => prev.filter((_, j) => j !== i))}
            >
              <Text style={{ fontSize: 40 }}>{s.emoji}</Text>
            </Pressable>
          ))}
          {selectedEmoji && (
            <View style={styles.placeHint}>
              <Text style={{ color: colors.text, fontSize: 12 }}>
                Tap anywhere to place {selectedEmoji} · tap a sticker to remove it
              </Text>
            </View>
          )}
        </Pressable>

        <View style={styles.composeControls}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {EMOJIS.map((e) => (
              <Pressable
                key={e}
                style={[styles.emojiBtn, selectedEmoji === e && styles.emojiBtnActive]}
                onPress={() => setSelectedEmoji(selectedEmoji === e ? null : e)}
              >
                <Text style={{ fontSize: 22 }}>{e}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <TextInput
            style={styles.composeInput}
            placeholder="Add a caption…"
            placeholderTextColor={colors.muted}
            value={caption}
            onChangeText={setCaption}
          />
          <TextInput
            style={styles.composeInput}
            placeholder="🎵 Add music (song · artist)"
            placeholderTextColor={colors.muted}
            value={music}
            onChangeText={setMusic}
          />
          <ErrorBanner message={error} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button title={busy ? "Posting…" : "Share to story"} onPress={post} busy={busy} />
            </View>
            <Button title="Discard" onPress={onClose} variant="secondary" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------- viewer ----------

const IMAGE_DURATION_MS = 5000;
const VIDEO_DURATION_MS = 15000;

export function StoryViewer({
  token,
  groups,
  startGroup,
  onClose,
}: {
  token: string;
  groups: StoryGroup[];
  startGroup: number;
  onClose: () => void;
}) {
  const [g, setG] = useState(startGroup);
  const [s, setS] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const group = groups[g];
  const story: Story | undefined = group?.stories[s];

  const advance = useCallback(() => {
    if (!group) return onClose();
    if (s + 1 < group.stories.length) setS(s + 1);
    else if (g + 1 < groups.length) {
      setG(g + 1);
      setS(0);
    } else onClose();
  }, [g, s, group, groups.length, onClose]);

  function back() {
    if (s > 0) setS(s - 1);
    else if (g > 0) {
      setG(g - 1);
      setS(groups[g - 1].stories.length - 1);
    }
  }

  useEffect(() => {
    if (!story) return;
    timer.current && clearTimeout(timer.current);
    timer.current = setTimeout(advance, story.mediaType === "video" ? VIDEO_DURATION_MS : IMAGE_DURATION_MS);
    return () => {
      timer.current && clearTimeout(timer.current);
    };
  }, [story, advance]);

  const mediaUrl = story ? absUrl(story.mediaUrl) : null;
  const player = useVideoPlayer(story?.mediaType === "video" ? mediaUrl : null, (p) => {
    p.loop = false;
    p.play();
  });

  async function remove() {
    if (!story) return;
    try {
      await api.deleteStory(token, story.id);
      onClose();
    } catch {
      onClose();
    }
  }

  if (!story) return null;

  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewerRoot}>
        {story.mediaType === "video" ? (
          <VideoView
            key={story.id}
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            nativeControls={false}
          />
        ) : mediaUrl ? (
          <Image key={story.id} source={{ uri: mediaUrl }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        ) : (
          <ActivityIndicator color={colors.accent} style={{ flex: 1 }} />
        )}

        {story.stickers.map((st, i) => (
          <Text
            key={i}
            style={{ fontSize: 44, left: `${st.x * 100}%`, position: "absolute", top: `${st.y * 100}%` }}
          >
            {st.emoji}
          </Text>
        ))}

        {/* progress bars */}
        <View style={styles.progressRow}>
          {group.stories.map((_, i) => (
            <View key={i} style={[styles.progressSeg, i <= s && { backgroundColor: colors.accent }]} />
          ))}
        </View>

        {/* header */}
        <View style={styles.viewerHeader}>
          <Avatar user={group.user} size={34} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: "800" }}>{group.user.name}</Text>
            <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11 }}>
              {new Date(story.createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
            </Text>
          </View>
          {story.mine && (
            <Pressable onPress={remove} style={{ padding: 8 }}>
              <Text style={{ color: colors.danger, fontSize: 13, fontWeight: "700" }}>Delete</Text>
            </Pressable>
          )}
          <Pressable onPress={onClose} style={{ padding: 8 }}>
            <Text style={{ color: colors.text, fontSize: 22 }}>✕</Text>
          </Pressable>
        </View>

        {/* music + caption */}
        <View style={styles.viewerFooter}>
          {story.music && (
            <View style={styles.musicPill}>
              <Text style={{ color: colors.text, fontSize: 13 }}>🎵 {story.music}</Text>
            </View>
          )}
          {!!story.caption && <Text style={styles.viewerCaption}>{story.caption}</Text>}
        </View>

        {/* tap zones */}
        <Pressable style={[styles.tapZone, { left: 0 }]} onPress={back} />
        <Pressable style={[styles.tapZone, { right: 0 }]} onPress={advance} />
      </View>
    </Modal>
  );
}

/** Lightweight story access from profiles. */
export function useUserStories(token: string, userId: string) {
  const [stories, setStories] = useState<Story[]>([]);
  useEffect(() => {
    api
      .storiesForUser(token, userId)
      .then(({ stories }) => setStories(stories))
      .catch(() => {});
  }, [token, userId]);
  return stories;
}

export function userStoriesAsGroup(user: PublicUser, stories: Story[]): StoryGroup[] {
  return stories.length ? [{ user, stories }] : [];
}

const styles = StyleSheet.create({
  bubbleWrap: { alignItems: "center", width: 68 },
  bubble: {
    alignItems: "center",
    borderRadius: 34,
    height: 64,
    justifyContent: "center",
    width: 64,
  },
  bubbleRing: { borderColor: colors.accent, borderWidth: 2.5 },
  plusBadge: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderColor: colors.bg,
    borderRadius: 11,
    borderWidth: 2,
    bottom: 0,
    height: 22,
    justifyContent: "center",
    position: "absolute",
    right: 0,
    width: 22,
  },
  bubbleLabel: { color: colors.muted, fontSize: 11, marginTop: 4, maxWidth: 66 },
  composeRoot: { backgroundColor: "#000", flex: 1 },
  composeMedia: { height: SCREEN_H * 0.62, width: "100%" },
  placeHint: {
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 999,
    bottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    position: "absolute",
  },
  composeControls: { flex: 1, gap: 10, padding: 16 },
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
  composeInput: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  viewerRoot: { backgroundColor: "#000", flex: 1 },
  progressRow: {
    flexDirection: "row",
    gap: 4,
    left: 12,
    position: "absolute",
    right: 12,
    top: 50,
  },
  progressSeg: {
    backgroundColor: "rgba(255,255,255,0.3)",
    borderRadius: 2,
    flex: 1,
    height: 3,
  },
  viewerHeader: {
    alignItems: "center",
    flexDirection: "row",
    left: 12,
    position: "absolute",
    right: 12,
    top: 62,
  },
  viewerFooter: { alignItems: "flex-start", bottom: 46, gap: 8, left: 16, position: "absolute", right: 16 },
  musicPill: {
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  viewerCaption: {
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 12,
    color: "#fff",
    fontSize: 15,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tapZone: { bottom: 120, position: "absolute", top: 110, width: "35%" },
});
