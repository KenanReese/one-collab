import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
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
import * as WebBrowser from "expo-web-browser";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  absUrl,
  api,
  buildCallEventBody,
  buildCallInviteBody,
  parseCallEvent,
  parseCallInvite,
  type ChatCallEventKind,
  type ChatCallType,
  type Conversation,
  type GifResult,
  type Message,
  type PublicUser,
} from "../api";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, Card, ErrorBanner } from "../components";
import { colors } from "../theme";

type ChatMediaDraft = { base64DataUrl: string; mediaType: "image" | "video" | "gif"; previewUri: string };
type ChatGifDraft = { mediaUrl: string; previewUri: string; mediaType: "gif" };
const CALL_RINGING_MS = 45_000;

async function pickChatMedia(): Promise<ChatMediaDraft | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsEditing: false,
    quality: 0.8,
    base64: true,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  if (asset.type === "video") {
    const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
    const uri = asset.uri.toLowerCase();
    const mime = uri.endsWith(".mov") ? "video/quicktime" : uri.endsWith(".webm") ? "video/webm" : "video/mp4";
    return { base64DataUrl: `data:${mime};base64,${base64}`, mediaType: "video", previewUri: asset.uri };
  }
  const mimeType = asset.mimeType?.toLowerCase();
  const isGif = mimeType === "image/gif" || asset.uri.toLowerCase().endsWith(".gif");
  return {
    base64DataUrl: `data:${isGif ? "image/gif" : "image/jpeg"};base64,${asset.base64}`,
    mediaType: isGif ? "gif" : "image",
    previewUri: asset.uri,
  };
}

function MediaBubble({ messageMedia }: { messageMedia: NonNullable<Message["media"]> }) {
  const uri = absUrl(messageMedia.url) ?? undefined;
  const player = useVideoPlayer(uri ?? "", (p) => {
    p.loop = false;
  });

  if (!uri) return null;
  if (messageMedia.type === "video") {
    return <VideoView style={styles.mediaBubble} player={player} nativeControls />;
  }
  return <Image source={{ uri }} style={styles.mediaBubble} />;
}

export function MessagesScreen({
  token,
  onOpenChat,
}: {
  token: string;
  onOpenChat: (user: PublicUser) => void;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [results, setResults] = useState<PublicUser[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  function previewText(m: Message) {
    const event = parseCallEvent(m.body);
    if (event) {
      if (event.kind === "joined") return `${m.mine ? "You: " : ""}${event.type === "video" ? "🎥 Joined video call" : "📞 Joined voice call"}`;
      return `${m.mine ? "You: " : ""}${event.type === "video" ? "🎥 Missed video call" : "📞 Missed voice call"}`;
    }
    const invite = parseCallInvite(m.body);
    if (invite) {
      const ageMs = Date.now() - new Date(invite.startedAt).getTime();
      const ringing = ageMs <= CALL_RINGING_MS;
      if (ringing) return `${m.mine ? "You: " : ""}${invite.type === "video" ? "🎥 Video call ringing…" : "📞 Voice call ringing…"}`;
      return `${m.mine ? "You: " : ""}${invite.type === "video" ? "🎥 Missed video call" : "📞 Missed voice call"}`;
    }
    if (m.body) return `${m.mine ? "You: " : ""}${m.body}`;
    if (m.media?.type === "video") return `${m.mine ? "You: " : ""}🎬 Video`;
    if (m.media?.type === "gif") return `${m.mine ? "You: " : ""}✨ GIF`;
    if (m.media?.type === "image") return `${m.mine ? "You: " : ""}📷 Photo`;
    return "";
  }

  const refresh = useCallback(async () => {
    try {
      const { conversations } = await api.conversations(token);
      setConversations(conversations);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load messages.");
    }
  }, [token]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [refresh]);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setResults([]);
        return;
      }
      try {
        const { users } = await api.searchUsers(token, q.trim());
        setResults(users);
      } catch {
        // ignore search errors
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, token]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Messages</Text>
      <TextInput
        style={styles.search}
        placeholder="Search people…"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        value={q}
        onChangeText={setQ}
      />
      <ErrorBanner message={error} />

      {q.trim() ? (
        <FlatList
          data={results}
          keyExtractor={(u) => u.id}
          ListEmptyComponent={<Text style={{ color: colors.muted }}>No one found.</Text>}
          renderItem={({ item }) => (
            <Pressable
              style={styles.row}
              onPress={() => {
                setQ("");
                onOpenChat(item);
              }}
            >
              <Avatar user={item} size={44} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.name}>@{item.handle}</Text>
              </View>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(c) => c.user.id}
          contentContainerStyle={{ paddingBottom: 130 }}
          ListEmptyComponent={
            <Card style={{ alignItems: "center", paddingVertical: 40 }}>
              <Text style={{ color: colors.muted, textAlign: "center" }}>
                No conversations yet.{"\n"}Search for someone to say hi — then lock in a collab.
              </Text>
            </Card>
          }
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => onOpenChat(item.user)}>
              <Avatar user={item.user} size={44} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.name}>@{item.user.handle}</Text>
                <Text style={styles.preview} numberOfLines={1}>{previewText(item.lastMessage)}</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <Text style={styles.time}>
                  {new Date(item.lastMessage.createdAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </Text>
                {(item.unreadCount ?? 0) > 0 && (
                  <View style={styles.unreadBadge}>
                    <Text style={styles.unreadBadgeText}>
                      {item.unreadCount! > 99 ? "99+" : item.unreadCount}
                    </Text>
                  </View>
                )}
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

export function ChatScreen({
  token,
  user,
  onBack,
}: {
  token: string;
  user: PublicUser;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [mediaDraft, setMediaDraft] = useState<ChatMediaDraft | null>(null);
  const [gifDraft, setGifDraft] = useState<ChatGifDraft | null>(null);
  const [gifPickerOpen, setGifPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const insets = useSafeAreaInsets();

  const refresh = useCallback(async () => {
    try {
      const { messages } = await api.thread(token, user.id);
      setMessages(messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the chat.");
    }
  }, [token, user.id]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 3000);
    return () => clearInterval(interval);
  }, [refresh]);

  async function send() {
    const body = draft.trim();
    if (!body && !mediaDraft && !gifDraft) return;
    setDraft("");
    try {
      const { message } = await api.sendMessage(token, user.id, {
        body,
        mediaBase64: mediaDraft?.base64DataUrl,
        mediaUrl: gifDraft?.mediaUrl,
        mediaType: gifDraft?.mediaType,
      });
      setMessages((prev) => [...prev, message]);
      setMediaDraft(null);
      setGifDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed to send.");
      setDraft(body);
    }
  }

  async function openCallUrl(url: string) {
    await WebBrowser.openBrowserAsync(url);
  }

  async function startCall(type: ChatCallType) {
    try {
      const { call } = await api.startCall(token, user.id, type);
      const body = buildCallInviteBody(call.type, call.id, call.room, call.createdAt);
      const { message } = await api.sendMessage(token, user.id, { body });
      setMessages((prev) => [...prev, message]);
      await openCallUrl(call.joinUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start call.");
    }
  }

  async function sendCallEvent(kind: ChatCallEventKind, type: ChatCallType, callId: string, room?: string) {
    await api.sendMessage(token, user.id, { body: buildCallEventBody(kind, type, callId, room) });
  }

  async function joinCall(invite: { type: ChatCallType; room: string; callId: string }) {
    try {
      const { call } = await api.joinCall(token, invite.callId);
      await sendCallEvent("joined", invite.type, invite.callId, invite.room);
      await openCallUrl(call.joinUrl);
    } catch {
      setError("Could not join call.");
    }
  }

  async function markMissed(invite: { type: ChatCallType; room: string; callId: string }) {
    try {
      await api.endCall(token, invite.callId, "missed");
      await sendCallEvent("missed", invite.type, invite.callId, invite.room);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update call status.");
    }
  }

  function inviteStatus(invite: { callId: string; room: string; startedAt: string }): "ringing" | "joined" | "missed" {
    const roomEvents = messages
      .map((m) => parseCallEvent(m.body))
      .filter((e): e is NonNullable<ReturnType<typeof parseCallEvent>> => Boolean(e && (e.callId === invite.callId || e.room === invite.room)));
    if (roomEvents.some((e) => e.kind === "joined")) return "joined";
    if (roomEvents.some((e) => e.kind === "missed")) return "missed";
    const ageMs = Date.now() - new Date(invite.startedAt).getTime();
    return ageMs <= CALL_RINGING_MS ? "ringing" : "missed";
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? Math.max(insets.top, 24) : 0}
    >
      <View style={styles.chatHeader}>
        <Text style={styles.back} onPress={onBack}>
          ‹ Back
        </Text>
        <Avatar user={user} size={32} />
        <Text style={[styles.name, { marginLeft: 10 }]}>@{user.handle}</Text>
        <View style={styles.callActions}>
          <Pressable style={styles.callBtn} onPress={() => startCall("voice")}>
            <Text style={styles.callBtnText}>📞</Text>
          </Pressable>
          <Pressable style={styles.callBtn} onPress={() => startCall("video")}>
            <Text style={styles.callBtnText}>🎥</Text>
          </Pressable>
        </View>
      </View>
      <ErrorBanner message={error} />
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ paddingVertical: 12 }}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}>
            {item.story && (
              <View style={styles.storyRef}>
                <Image
                  source={{ uri: absUrl(item.story.mediaUrl) ?? undefined }}
                  style={styles.storyThumb}
                />
                <Text style={{ color: item.mine ? "rgba(9,9,11,0.7)" : colors.muted, fontSize: 11 }}>
                  {item.mine ? "You replied to their story" : "Replied to your story"}
                </Text>
              </View>
            )}
            {item.media && <MediaBubble messageMedia={item.media} />}
            {(() => {
              const event = parseCallEvent(item.body);
              if (event) {
                return (
                  <Text style={{ color: item.mine ? "rgba(9,9,11,0.8)" : colors.muted, fontSize: 13, fontWeight: "700" }}>
                    {event.kind === "joined"
                      ? event.type === "video"
                        ? "🎥 Joined video call"
                        : "📞 Joined voice call"
                      : event.type === "video"
                      ? "🎥 Missed video call"
                      : "📞 Missed voice call"}
                  </Text>
                );
              }
              const invite = parseCallInvite(item.body);
              if (!invite) {
                return !!item.body ? (
                  <Text style={{ color: item.mine ? "#09090b" : colors.text, fontSize: 15 }}>{item.body}</Text>
                ) : null;
              }
              const status = inviteStatus(invite);
              return (
                <View style={[styles.callInviteCard, item.mine ? styles.callInviteMine : styles.callInviteTheirs]}>
                  <Text style={[styles.callInviteTitle, { color: item.mine ? "#09090b" : colors.text }]}>
                    {invite.type === "video" ? "🎥 Video call" : "📞 Voice call"} ·{" "}
                    {status === "ringing" ? "Ringing…" : status === "joined" ? "Connected" : "Missed"}
                  </Text>
                  <View style={styles.callInviteActions}>
                    <Pressable
                      style={[styles.joinCallBtn, item.mine ? styles.joinCallBtnMine : styles.joinCallBtnTheirs]}
                      onPress={() => joinCall(invite)}
                    >
                      <Text style={[styles.joinCallBtnText, { color: item.mine ? colors.accent : "#09090b" }]}>Join call</Text>
                    </Pressable>
                    {!item.mine && status === "ringing" && (
                      <Pressable style={styles.missedBtn} onPress={() => markMissed(invite)}>
                        <Text style={styles.missedBtnText}>Mark missed</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })()}
          </View>
        )}
      />
      {mediaDraft && (
        <View style={styles.mediaPreview}>
          {mediaDraft.mediaType === "video" ? (
            <Text style={{ color: colors.text, fontSize: 12 }}>🎬 Video ready to send</Text>
          ) : mediaDraft.mediaType === "gif" ? (
            <Image source={{ uri: mediaDraft.previewUri }} style={styles.mediaPreviewImage} />
          ) : (
            <Image source={{ uri: mediaDraft.previewUri }} style={styles.mediaPreviewImage} />
          )}
          <Pressable onPress={() => setMediaDraft(null)}>
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>Remove</Text>
          </Pressable>
        </View>
      )}
      {gifDraft && (
        <View style={styles.mediaPreview}>
          <Image source={{ uri: gifDraft.previewUri }} style={styles.mediaPreviewImage} />
          <Text style={{ color: colors.text, fontSize: 12 }}>✨ GIF ready to send</Text>
          <Pressable onPress={() => setGifDraft(null)}>
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>Remove</Text>
          </Pressable>
        </View>
      )}
      <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 12) + 6 }]}>
        <Pressable
          style={styles.mediaBtn}
          onPress={async () => {
            try {
              const picked = await pickChatMedia();
              if (picked) {
                setGifDraft(null);
                setMediaDraft(picked);
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not pick media.");
            }
          }}
        >
          <Text style={{ color: colors.text, fontSize: 18 }}>＋</Text>
        </Pressable>
        <Pressable style={styles.gifBtn} onPress={() => setGifPickerOpen(true)}>
          <Text style={styles.gifBtnText}>GIF</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          placeholder={`Message @${user.handle}…`}
          placeholderTextColor={colors.muted}
          value={draft}
          onChangeText={setDraft}
          multiline
        />
        <Pressable style={styles.sendBtn} onPress={send}>
          <Text style={{ color: "#09090b", fontWeight: "800" }}>Send</Text>
        </Pressable>
      </View>
      <GifPickerModal
        visible={gifPickerOpen}
        token={token}
        onClose={() => setGifPickerOpen(false)}
        onPick={(gif) => {
          setMediaDraft(null);
          setGifDraft({ mediaType: "gif", mediaUrl: gif.url, previewUri: gif.previewUrl });
          setGifPickerOpen(false);
        }}
      />
    </KeyboardAvoidingView>
  );
}

function GifPickerModal({
  visible,
  token,
  onClose,
  onPick,
}: {
  visible: boolean;
  token: string;
  onClose: () => void;
  onPick: (gif: GifResult) => void;
}) {
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<GifResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setGifs([]);
        return;
      }
      try {
        const { gifs } = await api.searchGifs(token, q.trim());
        setGifs(gifs);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not search GIFs.");
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, token, visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.pickerBackdrop}>
        <View style={[styles.pickerSheet, { paddingBottom: 16 + insets.bottom }]}>
          <View style={{ alignItems: "center", flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: "800" }}>Search GIFs</Text>
            <Pressable onPress={onClose}>
              <Text style={{ color: colors.accent, fontWeight: "700" }}>Done</Text>
            </Pressable>
          </View>
          <TextInput
            style={styles.search}
            placeholder="Search GIFs…"
            placeholderTextColor={colors.muted}
            value={q}
            onChangeText={setQ}
          />
          <ErrorBanner message={error} />
          <ScrollView contentContainerStyle={styles.gifGrid}>
            {gifs.map((g) => (
              <Pressable key={g.id} onPress={() => onPick(g)}>
                <Image source={{ uri: g.previewUrl }} style={styles.gifThumb} />
              </Pressable>
            ))}
            {q.trim() && gifs.length === 0 && !error && (
              <Text style={{ color: colors.muted, width: "100%" }}>No GIFs found.</Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.bg, flex: 1, paddingHorizontal: 16, paddingTop: 60 },
  title: { color: colors.text, fontSize: 24, fontWeight: "900", marginBottom: 12 },
  search: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  row: {
    alignItems: "center",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    paddingVertical: 12,
  },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  preview: { color: colors.muted, fontSize: 13, marginTop: 2 },
  time: { color: colors.muted, fontSize: 12 },
  unreadBadge: {
    alignItems: "center",
    backgroundColor: "#ef4444",
    borderRadius: 999,
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  unreadBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  chatHeader: { alignItems: "center", flexDirection: "row", marginBottom: 8 },
  callActions: { flexDirection: "row", gap: 8, marginLeft: "auto" },
  callBtn: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  callBtnText: { fontSize: 15 },
  back: { color: colors.accent, fontSize: 16, marginRight: 14 },
  bubble: {
    borderRadius: 16,
    marginVertical: 3,
    maxWidth: "80%",
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  mine: { alignSelf: "flex-end", backgroundColor: colors.accent },
  theirs: { alignSelf: "flex-start", backgroundColor: colors.card },
  callInviteCard: { gap: 8 },
  callInviteMine: {},
  callInviteTheirs: {},
  callInviteTitle: { fontSize: 13, fontWeight: "700" },
  callInviteActions: { alignItems: "center", flexDirection: "row", gap: 8 },
  joinCallBtn: {
    alignItems: "center",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    width: 88,
  },
  joinCallBtnMine: { backgroundColor: "#09090b" },
  joinCallBtnTheirs: { backgroundColor: colors.accent },
  joinCallBtnText: { fontSize: 12, fontWeight: "800" },
  missedBtn: {
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  missedBtnText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  storyRef: { alignItems: "center", flexDirection: "row", gap: 8, marginBottom: 6 },
  storyThumb: { borderRadius: 6, height: 44, width: 32 },
  mediaBubble: { borderRadius: 10, height: 170, marginBottom: 6, width: 170 },
  mediaPreview: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  mediaPreviewImage: { borderRadius: 8, height: 48, width: 48 },
  inputRow: { alignItems: "flex-end", flexDirection: "row", gap: 8, paddingTop: 8 },
  mediaBtn: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  gifBtn: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 11,
  },
  gifBtnText: { color: colors.text, fontSize: 12, fontWeight: "800" },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    fontSize: 15,
    maxHeight: 110,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sendBtn: {
    backgroundColor: colors.accent,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  pickerBackdrop: { backgroundColor: "rgba(0,0,0,0.82)", flex: 1, justifyContent: "flex-end" },
  pickerSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "75%",
    padding: 14,
  },
  gifGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 6 },
  gifThumb: { borderRadius: 8, height: 110, width: 110 },
});
