import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import { useVideoPlayer, VideoView } from "expo-video";
import { useAudioPlayer, setAudioModeAsync } from "expo-audio";
import Svg, { Circle } from "react-native-svg";
import {
  absUrl,
  api,
  type MusicStyle,
  type Story,
  type StoryGroup,
  type StorySticker,
  type StoryViewer as ViewerEntry,
  type TextLayer,
  type TextStyleKey,
  type Track,
  type PublicUser,
} from "../api";
import { Avatar, Button, ErrorBanner } from "../components";
import {
  OVERLAY_EMOJIS as EMOJIS,
  DraggableSticker,
  TextEditorModal,
  TextLayerView,
  TransformableText,
} from "../overlays";
import { colors } from "../theme";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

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
const VIDEO_MAX_MS = 15_000;
const VIDEO_MIN_MS = 900;
const ZOOM_SWIPE_DISTANCE = 220;
const ZOOM_MAX = 0.85;

async function mediaFromVideoUri(uri: string): Promise<CapturedMedia> {
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const mime = uri.toLowerCase().endsWith(".mov")
    ? "video/quicktime"
    : uri.toLowerCase().endsWith(".webm")
    ? "video/webm"
    : "video/mp4";
  return { base64DataUrl: `data:${mime};base64,${base64}`, mediaType: "video", previewUri: uri };
}

function latestStory(group: StoryGroup | undefined): Story | undefined {
  if (!group || group.stories.length === 0) return undefined;
  return group.stories[group.stories.length - 1];
}

function StoryVideoThumb({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.muted = true;
    p.pause();
  });
  return <VideoView player={player} style={styles.bubbleMedia} contentFit="cover" nativeControls={false} />;
}

function StoryBubblePreview({
  story,
  user,
  size,
}: {
  story?: Story;
  user: { name: string; avatarUrl?: string | null };
  size: number;
}) {
  const mediaUrl = story ? absUrl(story.mediaUrl) : null;
  if (mediaUrl && story?.mediaType === "video") {
    return <StoryVideoThumb uri={mediaUrl} />;
  }
  if (mediaUrl) {
    return <Image source={{ uri: mediaUrl }} style={styles.bubbleMedia} resizeMode="cover" />;
  }
  return <Avatar user={user} size={size} />;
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
  const [captureOpen, setCaptureOpen] = useState(false);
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

  function startCapture() {
    setError(null);
    setCaptureOpen(true);
  }

  const mine = groups.find((g) => g.user.id === me.id);
  const others = groups.filter((g) => g.user.id !== me.id);
  const viewerGroups = mine ? [mine, ...others] : others;

  return (
    <View style={{ marginBottom: 14 }}>
      <ErrorBanner message={error} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
        {/* Own bubble with + */}
        <Pressable
          style={styles.bubbleWrap}
          onPress={() => {
            if (mine) setViewerIndex(0);
            else startCapture();
          }}
        >
          <View style={styles.bubble}>
            <StoryBubblePreview story={latestStory(mine)} user={me} size={58} />
          </View>
          <Pressable
            style={styles.plusBadge}
            onPress={(event) => {
              event.stopPropagation();
              startCapture();
            }}
          >
            <Text style={{ color: "#09090b", fontSize: 14, fontWeight: "900", lineHeight: 16 }}>+</Text>
          </Pressable>
          <Text style={styles.bubbleLabel} numberOfLines={1}>
            Your story
          </Text>
        </Pressable>

        {others.map((g, i) => (
          <Pressable
            key={g.user.id}
            style={styles.bubbleWrap}
            onPress={() => setViewerIndex(mine ? i + 1 : i)}
          >
            <View style={[styles.bubble, styles.bubbleRing]}>
              <StoryBubblePreview story={latestStory(g)} user={g.user} size={54} />
            </View>
            <Text style={styles.bubbleLabel} numberOfLines={1}>
              {g.user.id === me.id ? "You" : `@${g.user.handle}`}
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

      {captureOpen && (
        <StoryCaptureModal
          onClose={() => setCaptureOpen(false)}
          onCaptured={(media) => {
            setCaptureOpen(false);
            setCompose(media);
          }}
        />
      )}

      {viewerIndex !== null && viewerGroups[viewerIndex] && (
        <StoryViewer
          token={token}
          groups={viewerGroups}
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

function StoryCaptureModal({
  onClose,
  onCaptured,
}: {
  onClose: () => void;
  onCaptured: (media: CapturedMedia) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [microphonePermission, requestMicrophonePermission] = useMicrophonePermissions();
  const camera = useRef<CameraView | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gestureStartY = useRef<number | null>(null);
  const longPressTriggered = useRef(false);
  const stopRequested = useRef(false);
  const pendingStopAfterStart = useRef(false);
  const recordingRef = useRef(false);
  const recordStart = useRef(0);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
    if (microphonePermission && !microphonePermission.granted && microphonePermission.canAskAgain) {
      requestMicrophonePermission();
    }
  }, [permission, requestPermission, microphonePermission, requestMicrophonePermission]);

  useEffect(() => {
    return () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (progressTimer.current) clearInterval(progressTimer.current);
      if (stopTimer.current) clearTimeout(stopTimer.current);
    };
  }, []);

  function beginCapturePress(startY: number) {
    longPressTriggered.current = false;
    pendingStopAfterStart.current = false;
    gestureStartY.current = startY;
    setZoom(0);
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      longPressTriggered.current = true;
      startRecording();
    }, 220);
  }

  function updateCaptureZoom(nextY: number) {
    if (!longPressTriggered.current || gestureStartY.current == null) return;
    const delta = gestureStartY.current - nextY;
    const pct = Math.max(0, Math.min(1, delta / ZOOM_SWIPE_DISTANCE));
    setZoom(pct * ZOOM_MAX);
  }

  function endCapturePress() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    gestureStartY.current = null;
    if (longPressTriggered.current) {
      if (recordingRef.current) stopRecording();
      else pendingStopAfterStart.current = true;
      return;
    }
    capturePhoto();
  }

  const captureResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        beginCapturePress(event.nativeEvent.pageY);
      },
      onPanResponderMove: (event) => {
        updateCaptureZoom(event.nativeEvent.pageY);
      },
      onPanResponderRelease: () => {
        endCapturePress();
      },
      onPanResponderTerminate: () => {
        endCapturePress();
      },
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  async function capturePhoto() {
    if (busy || recording || !camera.current) return;
    setBusy(true);
    setError(null);
    try {
      const shot = await camera.current.takePictureAsync({ quality: 0.7, base64: true, mirror: true });
      if (!shot?.uri || !shot?.base64) throw new Error("Could not capture photo.");
      onCaptured({
        base64DataUrl: `data:image/jpeg;base64,${shot.base64}`,
        mediaType: "image",
        previewUri: shot.uri,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not capture photo.");
      setBusy(false);
    }
  }

  async function startRecording() {
    if (busy || recording || !camera.current) return;
    if (!microphonePermission?.granted) {
      const requested = await requestMicrophonePermission();
      if (!requested.granted) {
        setError("Microphone access is required to record story videos.");
        return;
      }
    }
    setBusy(true);
    recordingRef.current = true;
    setRecording(true);
    setElapsedMs(0);
    setError(null);
    stopRequested.current = false;
    if (stopTimer.current) {
      clearTimeout(stopTimer.current);
      stopTimer.current = null;
    }
    recordStart.current = Date.now();
    progressTimer.current = setInterval(() => {
      setElapsedMs(Math.min(VIDEO_MAX_MS, Date.now() - recordStart.current));
    }, 100);
    if (pendingStopAfterStart.current) {
      pendingStopAfterStart.current = false;
      setTimeout(() => {
        stopRecording();
      }, 0);
    }
    try {
      const recorded = await camera.current.recordAsync({ maxDuration: VIDEO_MAX_MS / 1000 });
      if (!recorded?.uri) throw new Error("Could not record video.");
      const media = await mediaFromVideoUri(recorded.uri);
      onCaptured(media);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not record video.";
      if (!/before any data could be produced/i.test(message)) {
        setError(message);
      }
      setBusy(false);
    } finally {
      recordingRef.current = false;
      setRecording(false);
      if (progressTimer.current) clearInterval(progressTimer.current);
      progressTimer.current = null;
      setElapsedMs(0);
      setZoom(0);
    }
  }

  async function stopRecording() {
    if (!recordingRef.current || !camera.current) return;
    if (stopRequested.current) return;
    stopRequested.current = true;
    try {
      const elapsed = Date.now() - recordStart.current;
      const remaining = Math.max(0, VIDEO_MIN_MS - elapsed);
      if (remaining > 0) {
        stopTimer.current = setTimeout(() => {
          stopTimer.current = null;
          if (camera.current) camera.current.stopRecording();
        }, remaining);
      } else {
        camera.current.stopRecording();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not stop recording.");
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.captureRoot}>
        {permission?.granted ? (
          <CameraView style={StyleSheet.absoluteFill} ref={camera} facing="front" mirror zoom={zoom} />
        ) : (
          <View style={styles.captureCenter}>
            <Text style={{ color: colors.text, fontSize: 16, marginBottom: 12 }}>Camera access is required.</Text>
            <Button title="Grant camera access" onPress={requestPermission} />
          </View>
        )}
        <View style={styles.captureTop}>
          <Button title="Close" onPress={onClose} variant="secondary" />
          <Text style={styles.captureHint}>Tap for photo · Hold for 15s video</Text>
        </View>
        <View style={styles.captureBottom}>
          <ErrorBanner message={error} />
          <View
            {...captureResponder.panHandlers}
            style={[styles.captureTapArea, !permission?.granted && { opacity: 0.6 }]}
          >
            <View style={styles.captureRingBase} />
            {recording && (
              <Svg width={96} height={96} style={styles.captureProgressSvg}>
                <Circle
                  cx={48}
                  cy={48}
                  r={44}
                  stroke={colors.accent}
                  strokeWidth={4}
                  fill="none"
                  strokeDasharray={276.46}
                  strokeDashoffset={276.46 * (1 - elapsedMs / VIDEO_MAX_MS)}
                  strokeLinecap="round"
                  rotation={-90}
                  originX={48}
                  originY={48}
                />
              </Svg>
            )}
            <View style={[styles.captureButton, recording && styles.captureButtonRecording]} />
            {recording && (
              <Text style={styles.captureTimerText}>{Math.max(0, Math.ceil((VIDEO_MAX_MS - elapsedMs) / 1000))}</Text>
            )}
          </View>
          {recording && (
            <Text style={styles.captureZoomHint}>Slide up while holding to zoom ({zoom.toFixed(2)}x)</Text>
          )}
        </View>
      </View>
    </Modal>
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
  const [textLayers, setTextLayers] = useState<TextLayer[]>([]);
  const [editingText, setEditingText] = useState<number | "new" | null>(null);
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
        textLayers,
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
          {textLayers.map((layer, i) => (
            <TransformableText
              key={i}
              layer={layer}
              containerW={SCREEN_W}
              containerH={SCREEN_H * 0.62}
              onChange={(patch) =>
                setTextLayers((prev) => prev.map((l, j) => (j === i ? { ...l, ...patch } : l)))
              }
              onTap={() => setEditingText(i)}
            />
          ))}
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
            onPress={() => setEditingText("new")}
          >
            <Text style={{ color: colors.text, fontSize: 14 }}>
              Aa Add text{textLayers.length > 0 ? ` (${textLayers.length})` : ""}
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
                { text, style, x: 0.1, y: 0.3 + prev.length * 0.08, scale: 1, rotate: 0 },
              ]);
            } else {
              setTextLayers((prev) => prev.map((l, i) => (i === editingText ? { ...l, text, style } : l)));
            }
            setEditingText(null);
          }}
        />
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

        {story.textLayers.map((layer, i) => (
          <TextLayerView key={i} layer={layer} maxWidth={SCREEN_W * 0.85} />
        ))}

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
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: "800" }}>@{group.user.handle}</Text>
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
                  placeholder={sent ? "Sent 💬" : `Reply to @${group.user.handle}…`}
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
                    @{v.user.handle}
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
  bubbleWrap: { alignItems: "center", position: "relative", width: 68 },
  bubble: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: 34,
    height: 64,
    justifyContent: "center",
    overflow: "hidden",
    width: 64,
  },
  bubbleRing: { borderColor: colors.accent, borderWidth: 2.5 },
  bubbleMedia: { height: "100%", width: "100%" },
  plusBadge: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderColor: colors.bg,
    borderRadius: 11,
    borderWidth: 2,
    bottom: 20,
    height: 22,
    justifyContent: "center",
    position: "absolute",
    right: 2,
    zIndex: 5,
    width: 22,
  },
  bubbleLabel: { color: colors.muted, fontSize: 11, marginTop: 4, maxWidth: 66 },
  captureRoot: { backgroundColor: "#000", flex: 1 },
  captureCenter: { alignItems: "center", flex: 1, justifyContent: "center", paddingHorizontal: 20 },
  captureTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: Platform.select({ ios: 58, default: 24 }),
  },
  captureHint: {
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 999,
    color: "#fff",
    fontSize: 12,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  captureBottom: {
    alignItems: "center",
    bottom: 30,
    left: 0,
    position: "absolute",
    right: 0,
  },
  captureTapArea: {
    alignItems: "center",
    height: 110,
    justifyContent: "center",
    marginTop: 10,
    width: 110,
  },
  captureZoomHint: { color: colors.muted, fontSize: 12, marginTop: 10 },
  captureRingBase: {
    borderColor: "rgba(255,255,255,0.55)",
    borderRadius: 48,
    borderWidth: 3,
    height: 96,
    position: "absolute",
    width: 96,
  },
  captureProgressSvg: { position: "absolute" },
  captureButton: {
    backgroundColor: "#fff",
    borderRadius: 32,
    height: 64,
    width: 64,
  },
  captureButtonRecording: {
    backgroundColor: "#ef4444",
    borderRadius: 14,
    height: 38,
    width: 38,
  },
  captureTimerText: { color: "#fff", fontSize: 12, fontWeight: "700", marginTop: 8, position: "absolute", top: 96 },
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
