import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { absUrl, api, type Conversation, type Message, type PublicUser } from "../api";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, Card, ErrorBanner } from "../components";
import { colors } from "../theme";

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
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.preview}>@{item.handle}</Text>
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
                <Text style={styles.name}>{item.user.name}</Text>
                <Text style={styles.preview} numberOfLines={1}>
                  {item.lastMessage.mine ? "You: " : ""}
                  {item.lastMessage.body}
                </Text>
              </View>
              <Text style={styles.time}>
                {new Date(item.lastMessage.createdAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                })}
              </Text>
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
    if (!body) return;
    setDraft("");
    try {
      const { message } = await api.sendMessage(token, user.id, body);
      setMessages((prev) => [...prev, message]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed to send.");
      setDraft(body);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={0}
    >
      <View style={styles.chatHeader}>
        <Text style={styles.back} onPress={onBack}>
          ‹ Back
        </Text>
        <Avatar user={user} size={32} />
        <Text style={[styles.name, { marginLeft: 10 }]}>{user.name}</Text>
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
            <Text style={{ color: item.mine ? "#09090b" : colors.text, fontSize: 15 }}>{item.body}</Text>
          </View>
        )}
      />
      <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 12) + 6 }]}>
        <TextInput
          style={styles.input}
          placeholder={`Message ${user.name.split(" ")[0]}…`}
          placeholderTextColor={colors.muted}
          value={draft}
          onChangeText={setDraft}
          multiline
        />
        <Pressable style={styles.sendBtn} onPress={send}>
          <Text style={{ color: "#09090b", fontWeight: "800" }}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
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
  chatHeader: { alignItems: "center", flexDirection: "row", marginBottom: 8 },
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
  storyRef: { alignItems: "center", flexDirection: "row", gap: 8, marginBottom: 6 },
  storyThumb: { borderRadius: 6, height: 44, width: 32 },
  inputRow: { alignItems: "flex-end", flexDirection: "row", gap: 8, paddingTop: 8 },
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
});
