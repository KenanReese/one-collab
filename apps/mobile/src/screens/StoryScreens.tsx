import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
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
import { useAudioPlayer, setAudioModeAsync } from "expo-audio";
import {
  absUrl,
  api,
  type MusicStyle,
  type Story,
  type StoryGroup,
  type StorySticker,
  type StoryViewer as ViewerEntry,
  type TextOverlay,
  type TextStyleKey,
  type Track,
  type PublicUser,
} from "../api";
import { Avatar, Button, ErrorBanner } from "../components";
import { colors } from "../theme";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");
const EMOJIS = ["🔥", "❤️", "🎉", "😂", "🎤", "🎧", "💯", "👀", "✨", "🙌", "📸", "💃", "🕺", "🎟️", "💸", "⭐"];

/** Shared text style presets — keys match the API + web. */
export const TEXT_STYLE_DEFS: Record<
  TextStyleKey,
  { label: string; container: object; text: object }
> = {
  classic: {
    label: "Classic",
    container: {},
    text: {
      color: "#fff",
      fontSize: 26,
      fontWeight: "800",
      textShadowColor: "rgba(0,0,0,0.9)",
      textShadowOffset: { height: 2, width: 0 },
      textShadowRadius: 6,
    },
  },
  bar: {
    label: "Bar",
    container: { backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
    text: { color: "#09090b", fontSize: 24, fontWeight: "900" },
  },
  accent: {
    label: "Mint",
    container: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
    text: { color: "#09090b", fontSize: 24, fontWeight: "900" },
  },
  neon: {
    label: "Neon",
    container: {},
    text: {
      color: colors.accent,
      fontSize: 28,
      fontWeight: "900",
      textShadowColor: colors.accent,
      textShadowOffset: { height: 0, width: 0 },
      textShadowRadius: 14,
    },
  },
  mono: {
    label: "Type",
    container: { backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
    text: {
      color: "#fff",
      fontFamily: Platform.select({ android: "monospace", ios: "Courier" }),
      fontSize: 22,
      fontWeight: "700",
    },
  },
  serif: {
    label: "Serif",
    container: {},
    text: {
      color: "#fff",
      fontFamily: Platform.select({ android: "serif", ios: "Georgia" }),
      fontSize: 26,
      fontStyle: "italic",
      fontWeight: "700",
      textShadowColor: "rgba(0,0,0,0.9)",
      textShadowOffset: { height: 2, width: 0 },
      textShadowRadius: 6,
    },
  },
};

export function StyledText({ overlay, scale = 1 }: { overlay: TextOverlay; scale?: number }) {
  const def = TEXT_STYLE_DEFS[overlay.style] ?? TEXT_STYLE_DEFS.classic;
  const textStyle = { ...(def.text as { fontSize?: number }) };
  if (textStyle.fontSize) textStyle.fontSize = textStyle.fontSize * scale;
  return (
    <View style={[def.container, { maxWidth: SCREEN_W * 0.85 }]}>
      <Text style={textStyle as object}>{overlay.text}</Text>
    </View>
  );
}

/** Draggable, tappable text overlay for the composer. */
function DraggableText({
  overlay,
  containerW,
  containerH,
  onMove,
  onTap,
}: {
  overlay: TextOverlay;
  containerW: number;
  containerH: number;
  onMove: (x: number, y: number) => void;
  onTap: () => void;
}) {
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const moved = useRef(false);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        moved.current = false;
      },
      onPanResponderMove: (e, g) => {
        if (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) moved.current = true;
        const { pageX, pageY } = e.nativeEvent;
        moveRef.current(
          Math.min(Math.max(pageX / containerW - 0.1, 0), 0.9),
          Math.min(Math.max(pageY / containerH - 0.03, 0), 0.92)
        );
      },
      onPanResponderRelease: () => {
        if (!moved.current) tapRef.current();
      },
    })
  ).current;

  return (
    <View
      {...pan.panHandlers}
      style={{ left: `${overlay.x * 100}%`, position: "absolute", top: `${overlay.y * 100}%` }}
    >
      <StyledText overlay={overlay} />
    </View>
  );
}

// Let story music play even when the iOS silent switch is on.
setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});

/** Search the music library and pick a track (30s preview). */
function MusicPicker({
  token,
  onSelect,
  onClose,
}: {
  token: string;
  onSelect: (track: Track) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preview = useAudioPlayer();

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setTracks([]);
        return;
      }
      try {
        const { tracks } = await api.searchMusic(token, q.trim());
        setTracks(tracks);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Search failed.");
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q, token]);

  useEffect(() => {
    return () => {
      preview.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function togglePreview(track: Track) {
    if (playingId === track.id) {
      preview.pause();
      setPlayingId(null);
    } else {
      preview.replace({ uri: track.previewUrl });
      preview.play();
      setPlayingId(track.id);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.pickerBackdrop}>
        <View style={styles.pickerSheet}>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: "800", marginBottom: 10 }}>
            🎵 Add music
          </Text>
          <TextInput
            style={styles.composeInput}
            placeholder="Search songs or artists…"
            placeholderTextColor={colors.muted}
            autoFocus
            value={q}
            onChangeText={setQ}
          />
          <ErrorBanner message={error} />
          <ScrollView style={{ marginTop: 10, maxHeight: 320 }} keyboardShouldPersistTaps="handled">
            {tracks.map((t) => (
              <View key={t.id} style={styles.trackRow}>
                <Pressable onPress={() => togglePreview(t)}>
                  {t.artworkUrl ? (
                    <Image source={{ uri: t.artworkUrl }} style={styles.trackArt} />
                  ) : (
                    <View style={[styles.trackArt, { alignItems: "center", justifyContent: "center" }]}>
                      <Text>🎵</Text>
                    </View>
                  )}
                  <View style={styles.trackPlayBadge}>
                    <Text style={{ color: "#fff", fontSize: 10 }}>{playingId === t.id ? "⏸" : "▶"}</Text>
                  </View>
                </Pressable>
                <Pressable style={{ flex: 1, marginHorizontal: 10 }} onPress={() => togglePreview(t)}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: "700" }} numberOfLines={1}>
                    {t.title}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
                    {t.artist}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.trackUseBtn}
                  onPress={() => {
                    preview.pause();
                    onSelect(t);
                  }}
                >
                  <Text style={{ color: "#09090b", fontSize: 12, fontWeight: "800" }}>Use</Text>
                </Pressable>
              </View>
            ))}
            {q.trim() !== "" && tracks.length === 0 && !error && (
              <Text style={{ color: colors.muted, paddingVertical: 20, textAlign: "center" }}>
                No songs found.
              </Text>
            )}
          </ScrollView>
          <Button title="Close" onPress={onClose} variant="secondary" />
        </View>
      </View>
    </Modal>
  );
}

export type CapturedMedia = { base64DataUrl: string; mediaType: "image" | "video"; previewUri: string };

/**
 * Open the camera to capture a photo or short video for a story.
 * Android's system camera can only do one mode at a time, so the
 * kind must be chosen up front.
 */
export async function captureStoryMedia(kind: "image" | "video"): Promise<CapturedMedia | null> {
  const cam = await ImagePicker.requestCameraPermissionsAsync();
  if (!cam.granted) return null;
  const result = await ImagePicker.launchCameraAsync(
    kind === "video"
      ? {
          mediaTypes: ["videos"],
          videoMaxDuration: 15,
          videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
        }
      : { mediaTypes: ["images"], quality: 0.6, base64: true }
  );
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  if (kind === "video" || asset.type === "video") {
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
    Alert.alert("New story", "What do you want to capture?", [
      { text: "📷 Photo", onPress: () => capture("image") },
      { text: "🎥 Video (15s)", onPress: () => capture("video") },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function capture(kind: "image" | "video") {
    try {
      const media = await captureStoryMedia(kind);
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

/** A placed emoji you can drag around the canvas; long-press to remove. */
function DraggableSticker({
  sticker,
  containerW,
  containerH,
  onMove,
  onRemove,
}: {
  sticker: StorySticker;
  containerW: number;
  containerH: number;
  onMove: (x: number, y: number) => void;
  onRemove: () => void;
}) {
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const removeRef = useRef(onRemove);
  removeRef.current = onRemove;
  const grantAt = useRef(0);
  const moved = useRef(false);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        grantAt.current = Date.now();
        moved.current = false;
      },
      onPanResponderMove: (e, g) => {
        if (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) moved.current = true;
        const { pageX, pageY } = e.nativeEvent;
        moveRef.current(
          Math.min(Math.max(pageX / containerW, 0.03), 0.97),
          Math.min(Math.max(pageY / containerH, 0.03), 0.97)
        );
      },
      onPanResponderRelease: () => {
        // Long-press without dragging removes the sticker.
        if (!moved.current && Date.now() - grantAt.current > 450) removeRef.current();
      },
    })
  ).current;

  return (
    <View
      {...pan.panHandlers}
      style={{
        left: `${sticker.x * 100}%`,
        position: "absolute",
        top: `${sticker.y * 100}%`,
        transform: [{ translateX: -22 }, { translateY: -22 }],
      }}
    >
      <Text style={{ fontSize: 42 }}>{sticker.emoji}</Text>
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
  const [track, setTrack] = useState<Track | null>(null);
  const [musicStyle, setMusicStyle] = useState<MusicStyle>("card");
  const [musicOpen, setMusicOpen] = useState(false);
  const [textOverlay, setTextOverlay] = useState<TextOverlay | null>(null);
  const [textEditor, setTextEditor] = useState<{ draft: string; style: TextStyleKey } | null>(null);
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
        track,
        musicStyle,
        textOverlay,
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
            <DraggableSticker
              key={i}
              sticker={s}
              containerW={SCREEN_W}
              containerH={SCREEN_H * 0.62}
              onMove={(x, y) =>
                setStickers((prev) => prev.map((st, j) => (j === i ? { ...st, x, y } : st)))
              }
              onRemove={() => setStickers((prev) => prev.filter((_, j) => j !== i))}
            />
          ))}
          {textOverlay && (
            <DraggableText
              overlay={textOverlay}
              containerW={SCREEN_W}
              containerH={SCREEN_H * 0.62}
              onMove={(x, y) => setTextOverlay((prev) => (prev ? { ...prev, x, y } : prev))}
              onTap={() => setTextEditor({ draft: textOverlay.text, style: textOverlay.style })}
            />
          )}
          {selectedEmoji && (
            <View style={styles.placeHint}>
              <Text style={{ color: colors.text, fontSize: 12 }}>
                Tap to place {selectedEmoji} · drag to move · hold to remove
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
          <Pressable
            style={styles.addMusicBtn}
            onPress={() =>
              setTextEditor({ draft: textOverlay?.text ?? "", style: textOverlay?.style ?? "classic" })
            }
          >
            <Text style={{ color: colors.text, fontSize: 14 }}>
              {textOverlay ? "Aa Edit text" : "Aa Add text"}
            </Text>
          </Pressable>
          {track ? (
            <>
              <View style={styles.trackPill}>
                {track.artworkUrl && <Image source={{ uri: track.artworkUrl }} style={styles.trackPillArt} />}
                <Text style={{ color: colors.text, flex: 1, fontSize: 13 }} numberOfLines={1}>
                  🎵 {track.title} · {track.artist}
                </Text>
                <Pressable onPress={() => setTrack(null)}>
                  <Text style={{ color: colors.danger, fontSize: 16, paddingHorizontal: 6 }}>✕</Text>
                </Pressable>
              </View>
              <View style={styles.styleRow}>
                <Text style={{ color: colors.muted, fontSize: 12 }}>Show music as</Text>
                {(["card", "pill", "hidden"] as const).map((s) => (
                  <Pressable
                    key={s}
                    style={[styles.styleChip, musicStyle === s && styles.styleChipActive]}
                    onPress={() => setMusicStyle(s)}
                  >
                    <Text
                      style={{
                        color: musicStyle === s ? "#09090b" : colors.muted,
                        fontSize: 12,
                        fontWeight: "800",
                      }}
                    >
                      {s === "card" ? "Card" : s === "pill" ? "Small" : "Hidden"}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <Pressable style={styles.addMusicBtn} onPress={() => setMusicOpen(true)}>
              <Text style={{ color: colors.text, fontSize: 14 }}>🎵 Add music</Text>
            </Pressable>
          )}
          <ErrorBanner message={error} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button title={busy ? "Posting…" : "Share to story"} onPress={post} busy={busy} />
            </View>
            <Button title="Discard" onPress={onClose} variant="secondary" />
          </View>
        </View>
      </View>
      {musicOpen && (
        <MusicPicker
          token={token}
          onClose={() => setMusicOpen(false)}
          onSelect={(t) => {
            setTrack(t);
            setMusicOpen(false);
          }}
        />
      )}
      {textEditor && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setTextEditor(null)}>
          <View style={styles.textEditorBackdrop}>
            <View style={styles.textEditorPreview}>
              <StyledText overlay={{ text: textEditor.draft || "Your text", style: textEditor.style, x: 0, y: 0 }} />
            </View>
            <View style={styles.pickerSheet}>
              <TextInput
                style={styles.composeInput}
                placeholder="Type something…"
                placeholderTextColor={colors.muted}
                autoFocus
                multiline
                value={textEditor.draft}
                onChangeText={(draft) => setTextEditor({ ...textEditor, draft })}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(Object.keys(TEXT_STYLE_DEFS) as TextStyleKey[]).map((key) => (
                  <Pressable
                    key={key}
                    style={[styles.fontChip, textEditor.style === key && { borderColor: colors.accent, borderWidth: 2 }]}
                    onPress={() => setTextEditor({ ...textEditor, style: key })}
                  >
                    <StyledText overlay={{ text: "Aa", style: key, x: 0, y: 0 }} scale={0.72} />
                    <Text style={{ color: colors.muted, fontSize: 10, marginTop: 2 }}>
                      {TEXT_STYLE_DEFS[key].label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Done"
                    onPress={() => {
                      const text = textEditor.draft.trim();
                      if (text) {
                        setTextOverlay({
                          text,
                          style: textEditor.style,
                          x: textOverlay?.x ?? 0.1,
                          y: textOverlay?.y ?? 0.4,
                        });
                      } else {
                        setTextOverlay(null);
                      }
                      setTextEditor(null);
                    }}
                  />
                </View>
                {textOverlay && (
                  <Button
                    title="Remove"
                    variant="danger"
                    onPress={() => {
                      setTextOverlay(null);
                      setTextEditor(null);
                    }}
                  />
                )}
                <Button title="Cancel" onPress={() => setTextEditor(null)} variant="secondary" />
              </View>
            </View>
          </View>
        </Modal>
      )}
    </Modal>
  );
}

// ---------- viewer ----------

const IMAGE_DURATION_MS = 5000;
const VIDEO_DURATION_MS = 15000;

/** Looping 30s track preview that plays alongside a story. */
function StoryAudio({ url, paused }: { url: string; paused: boolean }) {
  const player = useAudioPlayer({ uri: url });
  useEffect(() => {
    player.loop = true;
    if (paused) player.pause();
    else player.play();
  }, [player, paused]);
  useEffect(() => {
    return () => {
      player.pause();
    };
  }, [player]);
  return null;
}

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
  const [paused, setPaused] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState<ViewerEntry[] | null>(null);
  const [reply, setReply] = useState("");
  const [sent, setSent] = useState(false);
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

  // Count the view (not for your own stories).
  useEffect(() => {
    if (story && !story.mine) {
      api.viewStory(token, story.id).catch(() => {});
    }
  }, [story, token]);

  useEffect(() => {
    if (!story || paused || viewersOpen) return;
    timer.current && clearTimeout(timer.current);
    timer.current = setTimeout(advance, story.mediaType === "video" ? VIDEO_DURATION_MS : IMAGE_DURATION_MS);
    return () => {
      timer.current && clearTimeout(timer.current);
    };
  }, [story, advance, paused, viewersOpen]);

  async function openViewers() {
    if (!story) return;
    setViewersOpen(true);
    setViewers(null);
    try {
      const { viewers } = await api.storyViewers(token, story.id);
      setViewers(viewers);
    } catch {
      setViewers([]);
    }
  }

  async function sendReply() {
    const body = reply.trim();
    if (!body || !story) return;
    setReply("");
    try {
      await api.replyToStory(token, story.id, body);
      setSent(true);
      setTimeout(() => setSent(false), 1500);
    } catch {
      setReply(body);
    }
  }

  const mediaUrl = story ? absUrl(story.mediaUrl) : null;
  const player = useVideoPlayer(story?.mediaType === "video" ? mediaUrl : null, (p) => {
    p.loop = false;
    p.play();
  });

  // When a track is attached, the track is the soundtrack — mute the clip's own audio.
  useEffect(() => {
    if (story?.mediaType === "video") player.muted = Boolean(story?.track);
  }, [story, player]);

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

        {story.track?.previewUrl && (
          <StoryAudio key={`audio-${story.id}`} url={story.track.previewUrl} paused={paused || viewersOpen} />
        )}

        {story.textOverlay && (
          <View
            style={{
              left: `${story.textOverlay.x * 100}%`,
              position: "absolute",
              top: `${story.textOverlay.y * 100}%`,
            }}
          >
            <StyledText overlay={story.textOverlay} />
          </View>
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

        {/* music + caption + actions */}
        <View style={styles.viewerFooter}>
          {story.music && story.musicStyle !== "hidden" && (
            story.musicStyle === "card" ? (
              <View style={styles.musicCard}>
                {story.track?.artworkUrl && (
                  <Image source={{ uri: story.track.artworkUrl }} style={styles.musicCardArt} />
                )}
                <View style={{ flexShrink: 1 }}>
                  <Text style={{ color: colors.text, fontSize: 13, fontWeight: "800" }} numberOfLines={1}>
                    {story.track?.title ?? story.music}
                  </Text>
                  <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11 }} numberOfLines={1}>
                    🎵 {story.track?.artist ?? "Now playing"}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.musicPillSmall}>
                <Text style={{ color: colors.text, fontSize: 11 }} numberOfLines={1}>
                  🎵 {story.track?.title ?? story.music}
                </Text>
              </View>
            )
          )}
          {!!story.caption && <Text style={styles.viewerCaption}>{story.caption}</Text>}

          {story.mine ? (
            <Pressable style={styles.viewsPill} onPress={openViewers}>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: "700" }}>
                👁 {story.viewCount} {story.viewCount === 1 ? "view" : "views"}
              </Text>
            </Pressable>
          ) : (
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : undefined}
              style={{ width: "100%" }}
            >
              <View style={styles.replyRow}>
                <TextInput
                  style={styles.replyInput}
                  placeholder={sent ? "Sent 💬" : `Reply to ${group.user.name.split(" ")[0]}…`}
                  placeholderTextColor={sent ? colors.accent : "rgba(255,255,255,0.6)"}
                  value={reply}
                  onChangeText={setReply}
                  onFocus={() => setPaused(true)}
                  onBlur={() => setPaused(false)}
                />
                <Pressable style={styles.replySend} onPress={sendReply}>
                  <Text style={{ color: "#09090b", fontWeight: "800" }}>Send</Text>
                </Pressable>
              </View>
            </KeyboardAvoidingView>
          )}
        </View>

        {/* tap zones */}
        <Pressable style={[styles.tapZone, { left: 0 }]} onPress={back} />
        <Pressable style={[styles.tapZone, { right: 0 }]} onPress={advance} />

        {/* viewers sheet (owner only) */}
        <Modal visible={viewersOpen} transparent animationType="slide" onRequestClose={() => setViewersOpen(false)}>
          <Pressable style={{ flex: 1 }} onPress={() => setViewersOpen(false)} />
          <View style={styles.viewersSheet}>
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800", marginBottom: 12 }}>
              Viewers
            </Text>
            {viewers === null && <ActivityIndicator color={colors.accent} />}
            {viewers?.length === 0 && (
              <Text style={{ color: colors.muted, paddingVertical: 14 }}>No views yet.</Text>
            )}
            <ScrollView style={{ maxHeight: 280 }}>
              {viewers?.map((v) => (
                <View key={v.user.id} style={styles.viewerRow}>
                  <Avatar user={v.user} size={36} />
                  <Text style={{ color: colors.text, flex: 1, fontSize: 14, fontWeight: "700", marginLeft: 10 }}>
                    {v.user.name}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {new Date(v.viewedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                  </Text>
                </View>
              ))}
            </ScrollView>
            <Button title="Close" onPress={() => setViewersOpen(false)} variant="secondary" />
          </View>
        </Modal>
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
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 999,
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  musicPillArt: { borderRadius: 4, height: 22, width: 22 },
  musicCard: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.7)",
    borderRadius: 14,
    flexDirection: "row",
    gap: 10,
    maxWidth: SCREEN_W * 0.75,
    padding: 10,
  },
  musicCardArt: { borderRadius: 8, height: 40, width: 40 },
  musicPillSmall: {
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 999,
    maxWidth: SCREEN_W * 0.6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  styleRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  styleChip: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  styleChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  textEditorBackdrop: { backgroundColor: "rgba(0,0,0,0.85)", flex: 1, justifyContent: "flex-end" },
  textEditorPreview: { alignItems: "center", flex: 1, justifyContent: "center", padding: 24 },
  fontChip: {
    alignItems: "center",
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pickerBackdrop: { backgroundColor: "rgba(0,0,0,0.7)", flex: 1, justifyContent: "flex-end" },
  pickerSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 8,
    padding: 18,
    paddingBottom: 30,
  },
  trackRow: {
    alignItems: "center",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    paddingVertical: 8,
  },
  trackArt: { backgroundColor: colors.bg, borderRadius: 8, height: 46, width: 46 },
  trackPlayBadge: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 9,
    bottom: 2,
    height: 18,
    justifyContent: "center",
    position: "absolute",
    right: 2,
    width: 18,
  },
  trackUseBtn: {
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  trackPill: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.accent,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  trackPillArt: { borderRadius: 6, height: 30, width: 30 },
  addMusicBtn: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderStyle: "dashed",
    borderWidth: 1,
    paddingVertical: 11,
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
  viewsPill: {
    backgroundColor: "rgba(0,0,0,0.65)",
    borderColor: "rgba(255,255,255,0.25)",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  replyRow: { flexDirection: "row", gap: 8, width: "100%" },
  replyInput: {
    backgroundColor: "rgba(0,0,0,0.6)",
    borderColor: "rgba(255,255,255,0.35)",
    borderRadius: 999,
    borderWidth: 1,
    color: "#fff",
    flex: 1,
    fontSize: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  replySend: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 999,
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  viewersSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 6,
    padding: 20,
    paddingBottom: 34,
  },
  viewerRow: {
    alignItems: "center",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    paddingVertical: 10,
  },
  tapZone: { bottom: 120, position: "absolute", top: 110, width: "35%" },
});
