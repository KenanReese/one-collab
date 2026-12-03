import React, { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api, type PublicUser } from "../api";
import { Avatar, ErrorBanner } from "../components";
import { colors } from "../theme";

export function SearchScreen({
  token,
  onOpenProfile,
  onBack,
}: {
  token: string;
  onOpenProfile: (user: PublicUser) => void;
  onBack: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PublicUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setResults([]);
        setSearched(false);
        return;
      }
      try {
        const { users } = await api.searchUsers(token, q.trim());
        setResults(users);
        setSearched(true);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Search failed.");
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, token]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.back} onPress={onBack}>
          ‹ Back
        </Text>
        <TextInput
          style={styles.input}
          placeholder="Search people…"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoFocus
          value={q}
          onChangeText={setQ}
        />
      </View>
      <ErrorBanner message={error} />
      <FlatList
        data={results}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={
          <Text style={{ color: colors.muted, marginTop: 30, textAlign: "center" }}>
            {searched ? "No one found." : "Find creators, clients, and friends by name, handle, or email."}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => onOpenProfile(item)}>
            <Avatar user={item} size={46} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.sub} numberOfLines={1}>
                @{item.handle}
                {item.bio ? ` · ${item.bio}` : ""}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.bg, flex: 1, paddingHorizontal: 16, paddingTop: 60 },
  headerRow: { alignItems: "center", flexDirection: "row", gap: 12, marginBottom: 14 },
  back: { color: colors.accent, fontSize: 16 },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    fontSize: 15,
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
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
});
