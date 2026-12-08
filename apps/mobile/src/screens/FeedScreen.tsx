import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { absUrl, api, type BuyTicketResult, type Comment, type OCEvent, type Post, type PublicUser, type ReactionKind, type User } from "../api";
import { useStripe } from "@stripe/stripe-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, Button, Card, ErrorBanner } from "../components";
import { TicketQrModal } from "./EventScreens";
import { StoriesRow } from "./StoryScreens";
import { TextLayerView } from "../overlays";
import { colors } from "../theme";

type FeedItem = { key: string; type: "post"; post: Post } | { key: string; type: "event"; event: OCEvent };

/** Weave events into the posts stream (one event every few posts). */
function mergeFeed(posts: Post[], events: OCEvent[]): FeedItem[] {
  const items: FeedItem[] = [];
  const queue = [...events];
  posts.forEach((post, i) => {
    items.push({ key: `p-${post.id}`, type: "post", post });
    if ((i + 1) % 3 === 0 && queue.length > 0) {
      const ev = queue.shift()!;
      items.push({ key: `e-${ev.id}`, type: "event", event: ev });
    }
  });
  for (const ev of queue) items.push({ key: `e-${ev.id}`, type: "event", event: ev });
  return items;
}

const REACTIONS: { kind: ReactionKind; emoji: string }[] = [
  { kind: "like", emoji: "👍" },
  { kind: "heart", emoji: "❤️" },
  { kind: "sad", emoji: "😢" },
];

export function FeedScreen({
  token,
  me,
  onOpenProfile,
  onScanTickets,
}: {
  token: string;
  me: User;
  onOpenProfile: (user: PublicUser) => void;
  onScanTickets: (event: OCEvent) => void;
}) {
  const [scope, setScope] = useState<"all" | "following" | "events">("all");
  const [posts, setPosts] = useState<Post[]>([]);
  const [events, setEvents] = useState<OCEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [commentsFor, setCommentsFor] = useState<Post | null>(null);
  const [ticketFor, setTicketFor] = useState<OCEvent | null>(null);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const feedScope = scope === "following" ? "following" : "all";
      const [{ posts }, { events }] = await Promise.all([api.feed(token, feedScope), api.events(token)]);
      setPosts(posts);
      setEvents(events);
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

  function applyEvent(updated: OCEvent) {
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }

  async function buyTicket(event: OCEvent) {
    setBuyingId(event.id);
    setError(null);
    try {
      const res: BuyTicketResult = await api.buyTicket(token, event.id);
      if (res.paid) {
        applyEvent(res.event);
        setTicketFor(res.event);
        return;
      }
      if (!res.clientSecret) throw new Error("Payment could not be started.");
      const init = await initPaymentSheet({
        paymentIntentClientSecret: res.clientSecret,
        merchantDisplayName: "One Collab",
        style: "alwaysDark",
      });
      if (init.error) throw new Error(init.error.message);
      const sheet = await presentPaymentSheet();
      if (sheet.error) {
        if (sheet.error.code !== "Canceled") throw new Error(sheet.error.message);
        return;
      }
      const confirmed = await api.confirmTicket(token, res.ticket.id);
      applyEvent(confirmed.event);
      setTicketFor(confirmed.event);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not buy the ticket.");
    } finally {
      setBuyingId(null);
    }
  }

  const items = useMemo(() => {
    if (scope === "events") return events.map((event) => ({ key: `e-${event.id}`, type: "event" as const, event }));
    return mergeFeed(posts, events);
  }, [posts, events, scope]);

  function renderPost(item: Post) {
    return (
      <View style={styles.post}>
        <View style={styles.postHeader}>
          <Pressable style={styles.userRow} onPress={() => onOpenProfile(item.user)}>
            <Avatar user={item.user} size={36} />
            <View style={{ marginLeft: 10 }}>
            <Text style={styles.name}>@{item.user.handle}</Text>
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
        <View>
          <Image source={{ uri: absUrl(item.imageUrl) ?? undefined }} style={styles.image} />
          {item.overlays?.stickers?.map((st, i) => (
            <Text
              key={`s${i}`}
              style={{ fontSize: 34, left: `${st.x * 100}%`, position: "absolute", top: `${st.y * 100}%` }}
            >
              {st.emoji}
            </Text>
          ))}
          {item.overlays?.texts?.map((layer, i) => (
            <TextLayerView key={`t${i}`} layer={layer} />
          ))}
        </View>

        <View style={styles.actionRow}>
          {REACTIONS.map(({ kind, emoji }) => (
            <Pressable
              key={kind}
              style={[styles.reactBtn, item.myReaction === kind && styles.reactBtnActive]}
              onPress={() => reactTo(item, kind)}
            >
              <Text style={styles.reactEmoji}>{emoji}</Text>
              {item.reactions[kind] > 0 && (
                <Text style={[styles.reactCount, item.myReaction === kind && { color: colors.accent }]}>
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
            <Text style={styles.name}>@{item.user.handle} </Text>
            {item.caption}
          </Text>
        )}
        <Text style={styles.time}>{new Date(item.createdAt).toLocaleString()}</Text>
      </View>
    );
  }

  function renderEvent(ev: OCEvent) {
    return (
      <Card style={{ marginBottom: 24, overflow: "hidden", padding: 0 }}>
        <View style={styles.eventTag}>
          <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "900", letterSpacing: 1 }}>
            🎟️ EVENT
          </Text>
        </View>
        {ev.imageUrl && <Image source={{ uri: absUrl(ev.imageUrl) ?? undefined }} style={styles.eventImage} />}
        <View style={{ padding: 14 }}>
          <Text style={styles.eventTitle}>{ev.title}</Text>
          <Pressable onPress={() => onOpenProfile(ev.host)}>
            <Text style={styles.handle}>Hosted by @{ev.host.handle}</Text>
          </Pressable>
          <Text style={styles.eventMeta}>
            {new Date(ev.startsAt).toLocaleString()}
            {ev.location ? ` · ${ev.location}` : ""}
          </Text>
          <Text style={styles.eventPrice}>
            ${(ev.priceCents / 100).toFixed(0)} presale in-app
            {ev.gatePriceCents ? ` · $${(ev.gatePriceCents / 100).toFixed(0)} at the gate` : ""}
          </Text>
          <Text style={styles.eventMeta}>
            {ev.sold} going{ev.capacity ? ` · ${Math.max(ev.capacity - ev.sold, 0)} spots left` : ""}
          </Text>
          <View style={{ marginTop: 10 }}>
            {ev.isHost ? (
              <Button title="Scan tickets at the door" onPress={() => onScanTickets(ev)} variant="secondary" />
            ) : ev.myTicket && ev.myTicket.status !== "pending" ? (
              <Button
                title={ev.myTicket.status === "redeemed" ? "Scanned in ✓ · View ticket" : "View my ticket 🎟️"}
                onPress={() => setTicketFor(ev)}
                variant="secondary"
              />
            ) : ev.soldOut ? (
              <Button title="Sold out" onPress={() => {}} disabled variant="secondary" />
            ) : (
              <Button
                title={`Buy ticket · $${(ev.priceCents / 100).toFixed(2)}`}
                onPress={() => buyTicket(ev)}
                busy={buyingId === ev.id}
              />
            )}
          </View>
        </View>
      </Card>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>One Collab</Text>
      </View>
      <View style={styles.scopeRow}>
        {([
          { key: "all", label: "For you" },
          { key: "following", label: "Following" },
          { key: "events", label: "Events" },
        ] as const).map((s) => (
          <Pressable
            key={s.key}
            style={[styles.scopeBtn, scope === s.key && styles.scopeBtnActive]}
            onPress={() => setScope(s.key)}
          >
            <Text style={[styles.scopeText, scope === s.key && { color: "#09090b" }]}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
      <StoriesRow token={token} me={me} />
      <ErrorBanner message={error} />
      <FlatList
        data={items}
        keyExtractor={(i) => i.key}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingBottom: 130 }}
        ListEmptyComponent={
          !refreshing ? (
            <Card style={{ alignItems: "center", paddingVertical: 40 }}>
              <Text style={{ color: colors.muted, textAlign: "center" }}>
                {scope === "events"
                  ? "Events from creators show up here.\nTap one to buy tickets."
                  : scope === "following"
                  ? "Posts from people you follow show up here.\nFind creators in the For you tab."
                  : "Nothing here yet.\nShare your work from your profile — clients book who they can see."}
              </Text>
            </Card>
          ) : undefined
        }
        renderItem={({ item }) => (item.type === "post" ? renderPost(item.post) : renderEvent(item.event))}
      />

      {ticketFor && <TicketQrModal event={ticketFor} onClose={() => setTicketFor(null)} />}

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
  const insets = useSafeAreaInsets();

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
        <View style={[styles.sheet, { paddingBottom: 18 + insets.bottom }]}>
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
                    <Text style={styles.name}>@{item.user.handle} </Text>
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
  headerRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 10 },
  title: { color: colors.text, fontSize: 24, fontWeight: "900" },
  hostLink: { color: colors.accent, fontSize: 14, fontWeight: "800" },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: "800", marginBottom: 10 },
  eventTag: {
    backgroundColor: "rgba(52,211,153,0.1)",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  eventImage: { aspectRatio: 4 / 5, backgroundColor: colors.bg, width: "100%" },
  eventTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  eventMeta: { color: colors.muted, fontSize: 12, marginTop: 3 },
  eventPrice: { color: colors.accent, fontSize: 14, fontWeight: "800", marginTop: 6 },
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
