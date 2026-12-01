import React, { useCallback, useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { StripeProvider } from "@stripe/stripe-react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { api, session, type Collab, type OCEvent, type PaymentsConfig, type PublicUser, type User } from "./src/api";
import { registerForPush } from "./src/notifications";
import { CreateEventScreen, TicketScanScreen } from "./src/screens/EventScreens";
import { colors } from "./src/theme";
import { AuthScreen } from "./src/screens/AuthScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { NewCollabScreen } from "./src/screens/NewCollabScreen";
import { CollabDetailScreen } from "./src/screens/CollabDetailScreen";
import { ScanScreen } from "./src/screens/ScanScreen";
import { FeedScreen } from "./src/screens/FeedScreen";
import { CalendarScreen } from "./src/screens/CalendarScreen";
import { MessagesScreen, ChatScreen } from "./src/screens/MessagesScreen";
import { ProfileScreen, UserProfileScreen } from "./src/screens/ProfileScreen";

type Tab = "feed" | "calendar" | "collabs" | "messages" | "profile";

type Overlay =
  | { name: "detail"; collabId: string }
  | { name: "scan"; collab: Collab }
  | { name: "new"; prefillEmail?: string }
  | { name: "chat"; user: PublicUser }
  | { name: "user"; userId: string }
  | { name: "createEvent" }
  | { name: "ticketScan"; event: OCEvent };

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "feed", label: "Feed", icon: "▦" },
  { key: "calendar", label: "Schedule", icon: "▣" },
  { key: "collabs", label: "Collabs", icon: "⇄" },
  { key: "messages", label: "Chat", icon: "✉" },
  { key: "profile", label: "Profile", icon: "◉" },
];

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

function Root() {
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [booted, setBooted] = useState(false);
  const [tab, setTab] = useState<Tab>("feed");
  const [stack, setStack] = useState<Overlay[]>([]);
  const [payConfig, setPayConfig] = useState<PaymentsConfig | null>(null);

  const push = useCallback((o: Overlay) => setStack((s) => [...s, o]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);

  useEffect(() => {
    (async () => {
      const [stored, config] = await Promise.all([
        session.load(),
        api.paymentsConfig().catch(() => null),
      ]);
      setPayConfig(config);
      if (stored) {
        try {
          const { user } = await api.me(stored);
          setToken(stored);
          setMe(user);
          registerForPush(stored);
        } catch {
          await session.clear();
        }
      }
      setBooted(true);
    })();
  }, []);

  const signedOut = useCallback(() => {
    setToken(null);
    setMe(null);
    setStack([]);
    setTab("feed");
  }, []);

  if (!booted) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  if (!token || !me) {
    return (
      <>
        <StatusBar style="light" />
        <AuthScreen
          onSignedIn={async (t) => {
            setToken(t);
            registerForPush(t);
            try {
              const { user } = await api.me(t);
              setMe(user);
            } catch {
              // profile loads lazily
            }
          }}
        />
      </>
    );
  }

  const top = stack[stack.length - 1];

  const content = top ? (
    <>
      {top.name === "detail" && (
        <CollabDetailScreen
          token={token}
          collabId={top.collabId}
          onBack={pop}
          onScan={(collab) => push({ name: "scan", collab })}
        />
      )}
      {top.name === "scan" && (
        <ScanScreen
          token={token}
          collab={top.collab}
          onDone={() => pop()}
          onBack={pop}
        />
      )}
      {top.name === "new" && (
        <NewCollabScreen
          token={token}
          prefillEmail={top.prefillEmail}
          onCreated={(collabId) => setStack((s) => [...s.slice(0, -1), { name: "detail", collabId }])}
          onBack={pop}
        />
      )}
      {top.name === "chat" && <ChatScreen token={token} user={top.user} onBack={pop} />}
      {top.name === "createEvent" && <CreateEventScreen token={token} onCreated={pop} onBack={pop} />}
      {top.name === "ticketScan" && <TicketScanScreen token={token} event={top.event} onBack={pop} />}
      {top.name === "user" && (
        <UserProfileScreen
          token={token}
          userId={top.userId}
          onBack={pop}
          onMessage={(user) => push({ name: "chat", user })}
          onBook={(email) => push({ name: "new", prefillEmail: email })}
        />
      )}
    </>
  ) : (
    <>
      {tab === "feed" && (
        <FeedScreen
          token={token}
          onOpenProfile={(user) => push({ name: "user", userId: user.id })}
          onHostEvent={() => push({ name: "createEvent" })}
          onScanTickets={(event) => push({ name: "ticketScan", event })}
        />
      )}
      {tab === "calendar" && (
        <CalendarScreen token={token} onOpenCollab={(collabId) => push({ name: "detail", collabId })} />
      )}
      {tab === "collabs" && (
        <HomeScreen
          token={token}
          onOpenCollab={(collabId) => push({ name: "detail", collabId })}
          onNewCollab={() => push({ name: "new" })}
          onSignedOut={signedOut}
        />
      )}
      {tab === "messages" && (
        <MessagesScreen token={token} onOpenChat={(user) => push({ name: "chat", user })} />
      )}
      {tab === "profile" && <ProfileScreen token={token} me={me} onSignedOut={signedOut} />}
    </>
  );

  const app = (
    <View style={{ backgroundColor: colors.bg, flex: 1 }}>
      <StatusBar style="light" />
      {content}
      {!top && (
        <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 14) + 6 }]}>
          {TABS.map((t) => (
            <Pressable key={t.key} style={styles.tabBtn} onPress={() => setTab(t.key)}>
              <Text style={[styles.tabIcon, tab === t.key && { color: colors.accent }]}>{t.icon}</Text>
              <Text style={[styles.tabLabel, tab === t.key && { color: colors.accent }]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );

  if (payConfig?.provider === "stripe" && payConfig.publishableKey) {
    return (
      <StripeProvider publishableKey={payConfig.publishableKey} merchantIdentifier="merchant.com.onecollab">
        {app}
      </StripeProvider>
    );
  }
  return app;
}

const styles = StyleSheet.create({
  center: { alignItems: "center", backgroundColor: colors.bg, flex: 1, justifyContent: "center" },
  tabBar: {
    backgroundColor: "rgba(9,9,11,0.97)",
    borderTopColor: colors.border,
    borderTopWidth: 1,
    bottom: 0,
    flexDirection: "row",
    left: 0,
    paddingTop: 10,
    position: "absolute",
    right: 0,
  },
  tabBtn: { alignItems: "center", flex: 1 },
  tabIcon: { color: colors.muted, fontSize: 20 },
  tabLabel: { color: colors.muted, fontSize: 10, marginTop: 2 },
});
