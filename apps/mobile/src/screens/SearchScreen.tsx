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
  const [type, setType] = useState<"all" | "influencer" | "brand">("all");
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
        const { users } = await api.searchUsers(token, q.trim(), type);
        setResults(users);
        setSearched(true);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Search failed.");
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, token, type]);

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
      <View style={styles.filterRow}>
        {([
          ["all", "All"],
          ["influencer", "Influencers"],
          ["brand", "Brands"],
        ] as const).map(([value, label]) => (
          <Pressable
            key={value}
            style={[styles.filterChip, type === value && styles.filterChipActive]}
            onPress={() => setType(value)}
          >
            <Text style={[styles.filterChipText, type === value && styles.filterChipTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        data={results}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={
          <Text style={{ color: colors.muted, marginTop: 30, textAlign: "center" }}>
            {searched ? "No matching accounts found." : "Find influencers and brands by name, handle, or email."}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => onOpenProfile(item)}>
            <Avatar user={item} size={46} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.name}>@{item.handle}</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {item.bio || (item.accountType === "brand" ? "Brand account" : item.accountType === "both" ? "Influencer + brand" : "Influencer")}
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
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  filterChip: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  filterChipActive: { borderColor: colors.accent, backgroundColor: colors.accentDark },
  filterChipText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  filterChipTextActive: { color: colors.accent },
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
