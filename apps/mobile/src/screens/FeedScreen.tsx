import React, { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { absUrl, api, type Comment, type Post, type PublicUser, type ReactionKind } from "../api";
import { Avatar, Card, ErrorBanner } from "../components";
import { colors } from "../theme";

const REACTIONS: { kind: ReactionKind; emoji: string }[] = [
  { kind: "like", emoji: "👍" },
  { kind: "heart", emoji: "❤️" },
  { kind: "sad", emoji: "😢" },
];

export function FeedScreen({
  token,
  onOpenProfile,
}: {
  token: string;
  onOpenProfile: (user: PublicUser) => void;
}) {
  const [scope, setScope] = useState<"all" | "following">("all");
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [commentsFor, setCommentsFor] = useState<Post | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const { posts } = await api.feed(token, scope);
      setPosts(posts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the feed.");
    } finally {
      setRefreshing(false);
    }
  }, [token, scope]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function toggleFollow(post: Post) {
    try {
      if (post.isFollowing) await api.unfollow(token, post.user.id);
      else await api.follow(token, post.user.id);
      setPosts((prev) =>
        prev.map((p) => (p.user.id === post.user.id ? { ...p, isFollowing: !post.isFollowing } : p))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update follow.");
    }
  }

  async function reactTo(post: Post, kind: ReactionKind) {
    try {
      const summary = await api.react(token, post.id, kind);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...summary } : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not react.");
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>One Collab</Text>
      <View style={styles.scopeRow}>
        {(["all", "following"] as const).map((s) => (
          <Pressable
            key={s}
            style={[styles.scopeBtn, scope === s && styles.scopeBtnActive]}
            onPress={() => setScope(s)}
          >
            <Text style={[styles.scopeText, scope === s && { color: "#09090b" }]}>
              {s === "all" ? "For you" : "Following"}
            </Text>
          </Pressable>
        ))}
      </View>
      <ErrorBanner message={error} />
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingBottom: 90 }}
        ListEmptyComponent={
          !refreshing ? (
            <Card style={{ alignItems: "center", paddingVertical: 40 }}>
              <Text style={{ color: colors.muted, textAlign: "center" }}>
                {scope === "following"
                  ? "Posts from people you follow show up here.\nFind creators in the For you tab."
                  : "Nothing here yet.\nShare your work from your profile — clients book who they can see."}
              </Text>
            </Card>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={styles.post}>
            <View style={styles.postHeader}>
              <Pressable style={styles.userRow} onPress={() => onOpenProfile(item.user)}>
                <Avatar user={item.user} size={36} />
                <View style={{ marginLeft: 10 }}>
                  <Text style={styles.name}>{item.user.name}</Text>
                  <Text style={styles.handle}>@{item.user.handle}</Text>
                </View>
              </Pressable>
              {!item.isMine && (
                <Pressable onPress={() => toggleFollow(item)}>
                  <Text style={[styles.follow, item.isFollowing && { color: colors.muted }]}>
                    {item.isFollowing ? "Following" : "Follow"}
                  </Text>
                </Pressable>
              )}
            </View>
            <Image source={{ uri: absUrl(item.imageUrl) ?? undefined }} style={styles.image} />

            <View style={styles.actionRow}>
              {REACTIONS.map(({ kind, emoji }) => (
                <Pressable
                  key={kind}
                  style={[styles.reactBtn, item.myReaction === kind && styles.reactBtnActive]}
                  onPress={() => reactTo(item, kind)}
                >
                  <Text style={styles.reactEmoji}>{emoji}</Text>
                  {item.reactions[kind] > 0 && (
                    <Text
                      style={[styles.reactCount, item.myReaction === kind && { color: colors.accent }]}
                    >
                      {item.reactions[kind]}
                    </Text>
                  )}
                </Pressable>
              ))}
              <Pressable style={styles.reactBtn} onPress={() => setCommentsFor(item)}>
                <Text style={styles.reactEmoji}>💬</Text>
                {item.commentCount > 0 && <Text style={styles.reactCount}>{item.commentCount}</Text>}
              </Pressable>
            </View>

            {!!item.caption && (
              <Text style={styles.caption}>
                <Text style={styles.name}>{item.user.handle} </Text>
                {item.caption}
              </Text>
            )}
            <Text style={styles.time}>{new Date(item.createdAt).toLocaleString()}</Text>
          </View>
        )}
      />

      {commentsFor && (
        <CommentsSheet
          token={token}
          post={commentsFor}
          onClose={(added) => {
            if (added > 0) {
              setPosts((prev) =>
                prev.map((p) => (p.id === commentsFor.id ? { ...p, commentCount: p.commentCount + added } : p))
              );
            }
            setCommentsFor(null);
          }}
          onOpenProfile={onOpenProfile}
        />
      )}
    </View>
  );
}

function CommentsSheet({
  token,
  post,
  onClose,
  onOpenProfile,
}: {
  token: string;
  post: Post;
  onClose: (added: number) => void;
  onOpenProfile: (user: PublicUser) => void;
}) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [draft, setDraft] = useState("");
  const [added, setAdded] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .comments(token, post.id)
      .then(({ comments }) => setComments(comments))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load comments."));
  }, [token, post.id]);

  async function send() {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    try {
      const { comment } = await api.addComment(token, post.id, body);
      setComments((prev) => [...prev, comment]);
      setAdded((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post the comment.");
      setDraft(body);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => onClose(added)}>
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={{ flex: 1 }} onPress={() => onClose(added)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Comments</Text>
            <Text style={styles.sheetClose} onPress={() => onClose(added)}>
              Done
            </Text>
          </View>
          <ErrorBanner message={error} />
          <FlatList
            data={comments}
            keyExtractor={(c) => c.id}
            style={{ maxHeight: 360 }}
            ListEmptyComponent={
              <Text style={{ color: colors.muted, paddingVertical: 20, textAlign: "center" }}>
                Be the first to comment.
              </Text>
            }
            renderItem={({ item }) => (
              <View style={styles.commentRow}>
                <Pressable onPress={() => onOpenProfile(item.user)}>
                  <Avatar user={item.user} size={32} />
                </Pressable>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.caption}>
                    <Text style={styles.name}>{item.user.handle} </Text>
                    {item.body}
                  </Text>
                  <Text style={styles.time}>{new Date(item.createdAt).toLocaleString()}</Text>
                </View>
              </View>
            )}
          />
          <View style={styles.commentInputRow}>
            <TextInput
              style={styles.commentInput}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              value={draft}
              onChangeText={setDraft}
              multiline
            />
            <Pressable style={styles.sendBtn} onPress={send}>
              <Text style={{ color: "#09090b", fontWeight: "800" }}>Post</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.bg, flex: 1, paddingHorizontal: 16, paddingTop: 60 },
  title: { color: colors.text, fontSize: 24, fontWeight: "900", marginBottom: 10 },
  scopeRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  scopeBtn: {
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  scopeBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  scopeText: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  post: { marginBottom: 24 },
  postHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  userRow: { alignItems: "center", flexDirection: "row" },
  name: { color: colors.text, fontSize: 14, fontWeight: "700" },
  handle: { color: colors.muted, fontSize: 12 },
  follow: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  image: {
    aspectRatio: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
    width: "100%",
  },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  reactBtn: {
    alignItems: "center",
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  reactBtnActive: { backgroundColor: colors.accentDark, borderColor: colors.accent },
  reactEmoji: { fontSize: 15 },
  reactCount: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  caption: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 8 },
  time: { color: colors.muted, fontSize: 11, marginTop: 4 },
  sheetBackdrop: { backgroundColor: "rgba(0,0,0,0.7)", flex: 1, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    paddingBottom: 34,
  },
  sheetHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  sheetTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  sheetClose: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  commentRow: { flexDirection: "row", paddingVertical: 8 },
  commentInputRow: { alignItems: "flex-end", flexDirection: "row", gap: 8, marginTop: 10 },
  commentInput: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    fontSize: 14,
    maxHeight: 90,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  sendBtn: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
});
