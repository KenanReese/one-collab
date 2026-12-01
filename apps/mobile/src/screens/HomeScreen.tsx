import React, { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { api, money, session, type Collab, type User, ApiError } from "../api";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, ErrorBanner, StatusChip } from "../components";
import { colors } from "../theme";

export function HomeScreen({
  token,
  onOpenCollab,
  onNewCollab,
  onSignedOut,
}: {
  token: string;
  onOpenCollab: (id: string) => void;
  onNewCollab: () => void;
  onSignedOut: () => void;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const insets = useSafeAreaInsets();

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [{ user }, { collabs }] = await Promise.all([api.me(token), api.collabs(token)]);
      setUser(user);
      setCollabs(collabs);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await session.clear();
        onSignedOut();
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load collabs.");
    } finally {
      setRefreshing(false);
    }
  }, [token, onSignedOut]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function logout() {
    await session.clear();
    onSignedOut();
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.hello}>{user ? `Hey, ${user.name.split(" ")[0]}` : "One Collab"}</Text>
          {user && (
            <Text style={styles.balance}>
              Wallet <Text style={{ color: colors.accent, fontWeight: "700" }}>{money(user.balanceCents)}</Text>
            </Text>
          )}
        </View>
        <Text style={styles.logout} onPress={logout}>
          Log out
        </Text>
      </View>

      <ErrorBanner message={error} />

      <FlatList
        data={collabs}
        keyExtractor={(c) => c.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingBottom: 160 + insets.bottom }}
        ListEmptyComponent={
          !refreshing ? (
            <Card style={{ alignItems: "center", paddingVertical: 40 }}>
              <Text style={{ color: colors.muted, textAlign: "center" }}>
                No collabs yet.{"\n"}Start one and lock in your first protected booking.
              </Text>
            </Card>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => onOpenCollab(item.id)}>
            <Card style={{ marginBottom: 12 }}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <StatusChip status={item.status} />
              </View>
              <Text style={styles.cardSub}>
                {item.role === "payer" ? `You → ${item.payee.name}` : `${item.payer.name} → You`}
              </Text>
              <Text style={styles.cardSub}>
                {new Date(item.scheduledAt).toLocaleString()}
                {item.location ? ` · ${item.location}` : ""}
              </Text>
              <Text style={styles.cardAmount}>{money(item.amountCents)}</Text>
            </Card>
          </Pressable>
        )}
      />

      <View style={[styles.fab, { bottom: 86 + insets.bottom }]}>
        <Button title="+ New collab" onPress={onNewCollab} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.bg, flex: 1, padding: 20, paddingTop: 64 },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  hello: { color: colors.text, fontSize: 26, fontWeight: "800" },
  balance: { color: colors.muted, fontSize: 14, marginTop: 2 },
  logout: { color: colors.muted, fontSize: 14 },
  cardTop: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  cardTitle: { color: colors.text, flex: 1, fontSize: 17, fontWeight: "700", marginRight: 8 },
  cardSub: { color: colors.muted, fontSize: 13, marginTop: 4 },
  cardAmount: { color: colors.accent, fontSize: 16, fontWeight: "800", marginTop: 8 },
  fab: { left: 20, position: "absolute", right: 20 },
});
