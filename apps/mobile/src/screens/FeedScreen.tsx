import React, { useCallback, useEffect, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { absUrl, api, type Post, type PublicUser } from "../api";
import { Avatar, Card, ErrorBanner } from "../components";
import { colors } from "../theme";

export function FeedScreen({
  token,
  onOpenProfile,
}: {
  token: string;
  onOpenProfile: (user: PublicUser) => void;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const { posts } = await api.feed(token);
      setPosts(posts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the feed.");
    } finally {
      setRefreshing(false);
    }
  }, [token]);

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

  return (
    <View style={styles.container}>
      <Text style={styles.title}>One Collab</Text>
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
                Nothing here yet.{"\n"}Share your work from your profile — clients book who they can see.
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.bg, flex: 1, paddingHorizontal: 16, paddingTop: 60 },
  title: { color: colors.text, fontSize: 24, fontWeight: "900", marginBottom: 12 },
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
  caption: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 8 },
  time: { color: colors.muted, fontSize: 11, marginTop: 4 },
});
