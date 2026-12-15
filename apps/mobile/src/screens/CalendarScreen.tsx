import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, money, type Collab } from "../api";
import { Card, ErrorBanner, StatusChip } from "../components";
import { colors, statusColors } from "../theme";

const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function CalendarScreen({
  token,
  onOpenCollab,
}: {
  token: string;
  onOpenCollab: (id: string) => void;
}) {
  const today = new Date();
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState<string>(dateKey(today));
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { collabs } = await api.collabs(token);
      setCollabs(collabs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your schedule.");
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const byDay = useMemo(() => {
    const map = new Map<string, Collab[]>();
    for (const c of collabs) {
      const key = dateKey(new Date(c.scheduledAt));
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return map;
  }, [collabs]);

  const cells = useMemo(() => {
    const firstDay = month.getDay();
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (Date | null)[] = Array(firstDay).fill(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(new Date(month.getFullYear(), month.getMonth(), d));
    return out;
  }, [month]);

  const selectedCollabs = (byDay.get(selected) ?? []).sort((a, b) =>
    a.scheduledAt.localeCompare(b.scheduledAt)
  );
  const upcoming = collabs
    .filter((c) => new Date(c.scheduledAt) >= new Date() && ["proposed", "terms_proposed", "accepted", "funded"].includes(c.status))
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
    .slice(0, 5);

  return (
    <ScrollView style={{ backgroundColor: colors.bg, flex: 1 }} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Schedule</Text>
      <ErrorBanner message={error} />

      <Card>
        <View style={styles.monthRow}>
          <Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
            <Text style={styles.monthNav}>‹</Text>
          </Pressable>
          <Text style={styles.monthLabel}>
            {month.toLocaleString("en-US", { month: "long", year: "numeric" })}
          </Text>
          <Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
            <Text style={styles.monthNav}>›</Text>
          </Pressable>
        </View>

        <View style={styles.grid}>
          {DAY_LABELS.map((d, i) => (
            <Text key={`${d}-${i}`} style={styles.dayLabel}>
              {d}
            </Text>
          ))}
          {cells.map((date, i) => {
            if (!date) return <View key={`b${i}`} style={styles.cell} />;
            const key = dateKey(date);
            const events = byDay.get(key) ?? [];
            const isSelected = key === selected;
            const isToday = key === dateKey(today);
            return (
              <Pressable key={key} style={styles.cell} onPress={() => setSelected(key)}>
                <View
                  style={[
                    styles.dayCircle,
                    isToday && { borderColor: colors.accent, borderWidth: 1 },
                    isSelected && { backgroundColor: colors.accent },
                  ]}
                >
                  <Text style={[styles.dayNum, isSelected && { color: "#09090b", fontWeight: "800" }]}>
                    {date.getDate()}
                  </Text>
                </View>
                <View style={styles.dotRow}>
                  {events.slice(0, 3).map((e) => (
                    <View
                      key={e.id}
                      style={[styles.dot, { backgroundColor: statusColors[e.status] ?? colors.muted }]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Text style={styles.sectionTitle}>
        {new Date(`${selected}T12:00:00`).toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
      </Text>
      {selectedCollabs.length === 0 && (
        <Text style={{ color: colors.muted, marginBottom: 12 }}>No collabs this day.</Text>
      )}
      {selectedCollabs.map((c) => (
        <EventCard key={c.id} collab={c} onPress={() => onOpenCollab(c.id)} />
      ))}

      <Text style={styles.sectionTitle}>Upcoming</Text>
      {upcoming.length === 0 && <Text style={{ color: colors.muted }}>Nothing scheduled yet.</Text>}
      {upcoming.map((c) => (
        <EventCard key={`u-${c.id}`} collab={c} onPress={() => onOpenCollab(c.id)} showDate />
      ))}
    </ScrollView>
  );
}

function EventCard({
  collab,
  onPress,
  showDate = false,
}: {
  collab: Collab;
  onPress: () => void;
  showDate?: boolean;
}) {
  const when = new Date(collab.scheduledAt);
  return (
    <Pressable onPress={onPress}>
      <Card style={{ marginBottom: 10 }}>
        <View style={styles.eventRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.eventTitle} numberOfLines={1}>
              {collab.title}
            </Text>
            <Text style={styles.eventSub}>
              {showDate
                ? when.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
                : when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
              {collab.location ? ` · ${collab.location}` : ""} · {money(collab.amountCents)}
            </Text>
          </View>
          <StatusChip status={collab.status} />
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 140, paddingTop: 60 },
  title: { color: colors.text, fontSize: 24, fontWeight: "900", marginBottom: 12 },
  monthRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 10 },
  monthLabel: { color: colors.text, fontSize: 16, fontWeight: "700" },
  monthNav: { color: colors.accent, fontSize: 28, paddingHorizontal: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  dayLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
    paddingVertical: 4,
    textAlign: "center",
    width: `${100 / 7}%`,
  },
  cell: { alignItems: "center", paddingVertical: 4, width: `${100 / 7}%` },
  dayCircle: {
    alignItems: "center",
    borderRadius: 16,
    height: 32,
    justifyContent: "center",
    width: 32,
  },
  dayNum: { color: colors.text, fontSize: 14 },
  dotRow: { flexDirection: "row", gap: 2, height: 6, marginTop: 2 },
  dot: { borderRadius: 2, height: 4, width: 4 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700", marginBottom: 10, marginTop: 20 },
  eventRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  eventTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  eventSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
});
