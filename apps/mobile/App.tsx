import React, { useCallback, useEffect, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, BackHandler, Modal, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import { StripeProvider } from "@stripe/stripe-react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import {
  api,
  buildCallEventBody,
  session,
  type Collab,
  type OCEvent,
  type PaymentsConfig,
  type PublicUser,
  type User,
} from "./src/api";
import { registerForPush, subscribeToIncomingCalls, type IncomingCallPush } from "./src/notifications";
import {
  bringAppToForeground,
  endNativeCall,
  setupNativeCalling,
  showNativeIncomingCall,
  subscribeToNativeCallActions,
} from "./src/nativeCalling";
import { colors } from "./src/theme";
import { Avatar, OCLogo } from "./src/components";
import { AuthScreen } from "./src/screens/AuthScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { NewCollabScreen } from "./src/screens/NewCollabScreen";
import { CollabDetailScreen } from "./src/screens/CollabDetailScreen";
import { ScanScreen } from "./src/screens/ScanScreen";
import { FeedScreen } from "./src/screens/FeedScreen";
import { MessagesScreen, ChatScreen } from "./src/screens/MessagesScreen";
import { ProfileScreen, UserProfileScreen } from "./src/screens/ProfileScreen";
import { CreateEventScreen, TicketScanScreen } from "./src/screens/EventScreens";
import { CreateScreen } from "./src/screens/CreateScreen";
import { SearchScreen } from "./src/screens/SearchScreen";
import { WalletScreen, WalletTransactionsScreen } from "./src/screens/WalletScreens";
import { KycScreen } from "./src/screens/KycScreen";

type Tab = "feed" | "wallet" | "collabs" | "messages";
const CALL_RINGING_MS = 45_000;
const FALLBACK_RINGTONE = require("./assets/call-ringtone.wav");
const CALL_RINGTONE_SOURCE = process.env.EXPO_PUBLIC_OC_CALL_RINGTONE_URL?.trim() || FALLBACK_RINGTONE;
type IncomingCallState = IncomingCallPush & { receivedAt: number };

type Overlay =
  | { name: "detail"; collabId: string }
  | { name: "scan"; collab: Collab }
  | { name: "new"; prefillEmail?: string }
  | { name: "chat"; user: PublicUser }
  | { name: "user"; userId: string }
  | { name: "profile" }
  | { name: "walletTransactions" }
  | { name: "create" }
  | { name: "search" }
  | { name: "createEvent" }
  | { name: "ticketScan"; event: OCEvent };

type IconName = keyof typeof Ionicons.glyphMap;

const TABS: { key: Tab; label: string; icon: IconName; iconActive: IconName }[] = [
  { key: "feed", label: "Feed", icon: "home-outline", iconActive: "home" },
  { key: "wallet", label: "Wallet", icon: "wallet-outline", iconActive: "wallet" },
  { key: "collabs", label: "Collabs", icon: "briefcase-outline", iconActive: "briefcase" },
  { key: "messages", label: "Chat", icon: "chatbubble-outline", iconActive: "chatbubble" },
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
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null);
  const [incomingTick, setIncomingTick] = useState(Date.now());
  const [callActionBusy, setCallActionBusy] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const ringtone = useAudioPlayer();
  const nativeCallReady = useRef(false);
  const presentedNativeCallId = useRef<string | null>(null);

  const push = useCallback((o: Overlay) => setStack((s) => [...s, o]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const atRoot = stack.length === 0;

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

  // Keep the header avatar fresh (e.g. after editing the profile) whenever we return to a tab.
  useEffect(() => {
    if (token && atRoot) {
      api.me(token).then(({ user }) => setMe(user)).catch(() => {});
    }
  }, [token, atRoot]);

  const refreshUnreadChats = useCallback(async () => {
    if (!token) return;
    try {
      const { conversations } = await api.conversations(token);
      setUnreadChatCount(
        conversations.reduce((sum, c) => sum + Math.max(0, c.unreadCount ?? 0), 0)
      );
    } catch {
      // ignore badge refresh errors
    }
  }, [token]);

  useEffect(() => {
    refreshUnreadChats();
    const timer = setInterval(refreshUnreadChats, 5000);
    return () => clearInterval(timer);
  }, [refreshUnreadChats]);

  const signedOut = useCallback(() => {
    setToken(null);
    setMe(null);
    setStack([]);
    setTab("feed");
    setIncomingCall(null);
  }, []);

  const openChatByUserId = useCallback(
    async (userId: string) => {
      if (!token || !me) return;
      try {
        const { user } = await api.profile(token, userId);
        setTab("messages");
        setStack([{ name: "chat", user }]);
      } catch {
        // Chat can still be opened manually from Messages.
      }
    },
    [token, me]
  );

  useEffect(() => {
    if (!token || !me) return;
    return subscribeToIncomingCalls((call) => {
      setIncomingCall((prev) =>
        prev?.callId === call.callId
          ? prev
          : {
              ...call,
              receivedAt: Date.now(),
            }
      );
      setCallError(null);
    });
  }, [token, me]);

  useEffect(() => {
    let active = true;
    if (!token || !me) return;
    setupNativeCalling().then((ready) => {
      if (active) nativeCallReady.current = ready;
    });
    return () => {
      active = false;
    };
  }, [token, me]);

  useEffect(() => {
    if (!incomingCall) return;
    const tickTimer = setInterval(() => setIncomingTick(Date.now()), 250);
    let vibrateTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
      Vibration.vibrate(500);
    }, 1400);
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    ringtone.replace(CALL_RINGTONE_SOURCE);
    ringtone.loop = true;
    ringtone.play();
    return () => {
      clearInterval(tickTimer);
      if (vibrateTimer) clearInterval(vibrateTimer);
      vibrateTimer = null;
      Vibration.cancel();
      ringtone.pause();
    };
  }, [incomingCall, ringtone]);

  useEffect(() => {
    if (!nativeCallReady.current) return;
    if (incomingCall) {
      if (presentedNativeCallId.current !== incomingCall.callId) {
        showNativeIncomingCall(
          incomingCall.callId,
          incomingCall.callType === "video" ? "Incoming video call" : "Incoming voice call",
          incomingCall.callType === "video"
        );
        presentedNativeCallId.current = incomingCall.callId;
      }
      return;
    }
    if (presentedNativeCallId.current) {
      endNativeCall(presentedNativeCallId.current);
      presentedNativeCallId.current = null;
    }
  }, [incomingCall]);

  const autoMissIncomingCall = useCallback(
    async (call: IncomingCallState) => {
      if (!token) return;
      try {
        await api.endCall(token, call.callId, "missed");
        await api.sendMessage(token, call.chatUserId, {
          body: buildCallEventBody("missed", call.callType, call.callId),
        });
      } catch {
        // Best effort: caller can still see ringing timeout state in chat based on age.
      } finally {
        setIncomingCall((prev) => (prev?.callId === call.callId ? null : prev));
      }
    },
    [token]
  );

  useEffect(() => {
    if (!incomingCall || callActionBusy) return;
    const elapsed = incomingTick - incomingCall.receivedAt;
    if (elapsed < CALL_RINGING_MS) return;
    autoMissIncomingCall(incomingCall);
  }, [autoMissIncomingCall, incomingCall, callActionBusy, incomingTick]);

  const answerIncomingCall = useCallback(async () => {
    if (!token || !incomingCall || callActionBusy) return;
    setCallActionBusy(true);
    setCallError(null);
    try {
      const { call } = await api.joinCall(token, incomingCall.callId);
      await api.sendMessage(token, incomingCall.chatUserId, {
        body: buildCallEventBody("joined", incomingCall.callType, incomingCall.callId, call.room),
      });
      setIncomingCall(null);
      await openChatByUserId(incomingCall.chatUserId);
      await WebBrowser.openBrowserAsync(call.joinUrl);
    } catch (err) {
      setCallError(err instanceof Error ? err.message : "Could not join this call.");
    } finally {
      setCallActionBusy(false);
    }
  }, [token, incomingCall, callActionBusy, openChatByUserId]);

  const declineIncomingCall = useCallback(async () => {
    if (!token || !incomingCall || callActionBusy) return;
    setCallActionBusy(true);
    setCallError(null);
    try {
      await autoMissIncomingCall(incomingCall);
    } catch (err) {
      setCallError(err instanceof Error ? err.message : "Could not decline this call.");
    } finally {
      setCallActionBusy(false);
    }
  }, [token, incomingCall, callActionBusy, autoMissIncomingCall]);

  useEffect(() => {
    if (!nativeCallReady.current) return;
    return subscribeToNativeCallActions(
      (callId) => {
        if (incomingCall?.callId !== callId || callActionBusy) return;
        bringAppToForeground();
        answerIncomingCall();
      },
      (callId) => {
        if (incomingCall?.callId !== callId || callActionBusy) return;
        declineIncomingCall();
      }
    );
  }, [incomingCall, callActionBusy, answerIncomingCall, declineIncomingCall]);

  const incomingSecondsLeft = incomingCall
    ? Math.max(0, Math.ceil((CALL_RINGING_MS - (incomingTick - incomingCall.receivedAt)) / 1000))
    : 0;

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (incomingCall && !callActionBusy) {
        declineIncomingCall();
        return true;
      }
      if (stack.length > 0) {
        pop();
        return true;
      }
      if (tab !== "feed") {
        setTab("feed");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [incomingCall, callActionBusy, declineIncomingCall, stack.length, tab, pop]);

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
          onSignedIn={async (t, signedInUser) => {
            setToken(t);
            registerForPush(t);
            setMe(signedInUser);
          }}
        />
      </>
    );
  }

  if (me.kycStatus !== "verified") {
    return (
      <>
        <StatusBar style="light" />
        <KycScreen token={token} user={me} onUpdated={setMe} onSignedOut={signedOut} />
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
        <ScanScreen token={token} collab={top.collab} onDone={() => pop()} onBack={pop} />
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
      {top.name === "user" && (
        <UserProfileScreen
          token={token}
          userId={top.userId}
          onBack={pop}
          onMessage={(user) => push({ name: "chat", user })}
          onBook={(email) => push({ name: "new", prefillEmail: email })}
        />
      )}
      {top.name === "profile" && (
        <ProfileScreen
          token={token}
          me={me}
          onSignedOut={signedOut}
          onBack={pop}
          onOpenWallet={() => {
            setTab("wallet");
            pop();
          }}
        />
      )}
      {top.name === "walletTransactions" && (
        <WalletTransactionsScreen token={token} onBack={pop} />
      )}
      {top.name === "create" && (
        <CreateScreen
          token={token}
          onBack={pop}
          onPosted={pop}
          onHostEvent={() => setStack((s) => [...s.slice(0, -1), { name: "createEvent" }])}
        />
      )}
      {top.name === "createEvent" && <CreateEventScreen token={token} onCreated={pop} onBack={pop} />}
      {top.name === "ticketScan" && <TicketScanScreen token={token} event={top.event} onBack={pop} />}
      {top.name === "search" && (
        <SearchScreen
          token={token}
          onBack={pop}
          onOpenProfile={(user) =>
            user.id === me.id ? push({ name: "profile" }) : push({ name: "user", userId: user.id })
          }
        />
      )}
    </>
  ) : (
    <>
      {tab === "feed" && (
        <FeedScreen
          token={token}
          me={me}
          onOpenProfile={(user) =>
            user.id === me.id ? push({ name: "profile" }) : push({ name: "user", userId: user.id })
          }
          onScanTickets={(event) => push({ name: "ticketScan", event })}
        />
      )}
      {tab === "wallet" && (
        <WalletScreen
          token={token}
          me={me}
          onUserUpdated={setMe}
          onOpenTransactions={() => push({ name: "walletTransactions" })}
        />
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
    </>
  );

  const app = (
    <View style={{ backgroundColor: colors.bg, flex: 1 }}>
      <StatusBar style="light" />
      {content}

      {/* Header: search + avatar → my profile */}
      {!top && (
        <>
          <View style={[styles.headerBar, { height: Math.max(insets.top, 24) + 60 }]} />
          <View style={[styles.headerBrand, { top: Math.max(insets.top, 24) + 16 }]}>
            <OCLogo size={36} />
          </View>
          <View style={[styles.headerActions, { top: Math.max(insets.top, 24) + 12 }]}>
            <Pressable style={styles.searchBtn} onPress={() => push({ name: "search" })}>
              <Ionicons name="search" size={20} color={colors.text} />
            </Pressable>
            <Pressable style={styles.avatarBtn} onPress={() => push({ name: "profile" })}>
              <Avatar user={me} size={38} />
            </Pressable>
          </View>
        </>
      )}

      {/* Tab bar with center create button */}
      {!top && (
        <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 14) + 6 }]}>
          {TABS.slice(0, 2).map((t) => (
            <TabButton
              key={t.key}
              t={t}
              active={tab === t.key}
              onPress={() => {
                setTab(t.key);
                if (t.key === "messages") refreshUnreadChats();
              }}
              badge={t.key === "messages" ? unreadChatCount : 0}
            />
          ))}
          <View style={styles.tabBtn}>
            <Pressable style={styles.plusBtn} onPress={() => push({ name: "create" })}>
              <Ionicons name="add" size={30} color="#09090b" />
            </Pressable>
          </View>
          {TABS.slice(2).map((t) => (
            <TabButton
              key={t.key}
              t={t}
              active={tab === t.key}
              onPress={() => {
                setTab(t.key);
                if (t.key === "messages") refreshUnreadChats();
              }}
              badge={t.key === "messages" ? unreadChatCount : 0}
            />
          ))}
        </View>
      )}

      <Modal visible={Boolean(incomingCall)} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={styles.callOverlayBackdrop}>
          <View style={styles.callOverlayCard}>
            <Text style={styles.callOverlayTitle}>
              {incomingCall?.callType === "video" ? "Incoming video call" : "Incoming voice call"}
            </Text>
            <Text style={styles.callOverlaySub}>
              {incomingCall?.callType === "video"
                ? "Someone is inviting you to a secure One Collab video call."
                : "Someone is inviting you to a secure One Collab voice call."}
            </Text>
            <Text style={styles.callOverlayTimer}>
              Ringing ends in {incomingSecondsLeft}s
            </Text>
            {callError ? <Text style={styles.callOverlayError}>{callError}</Text> : null}
            <View style={styles.callOverlayActions}>
              <Pressable
                style={[styles.callOverlayBtn, styles.callOverlayDecline, callActionBusy && styles.callOverlayDisabled]}
                disabled={callActionBusy}
                onPress={declineIncomingCall}
              >
                <Text style={styles.callOverlayDeclineText}>Decline</Text>
              </Pressable>
              <Pressable
                style={[styles.callOverlayBtn, styles.callOverlayAccept, callActionBusy && styles.callOverlayDisabled]}
                disabled={callActionBusy}
                onPress={answerIncomingCall}
              >
                <Text style={styles.callOverlayAcceptText}>{callActionBusy ? "Joining..." : "Answer"}</Text>
              </Pressable>
            </View>
            <Pressable
              disabled={callActionBusy || !incomingCall}
              onPress={() => incomingCall && openChatByUserId(incomingCall.chatUserId)}
            >
              <Text style={styles.callOverlayOpenChat}>Open chat</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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

function TabButton({
  t,
  active,
  onPress,
  badge = 0,
}: {
  t: (typeof TABS)[number];
  active: boolean;
  onPress: () => void;
  badge?: number;
}) {
  return (
    <Pressable style={styles.tabBtn} onPress={onPress}>
      <View>
        <Ionicons name={active ? t.iconActive : t.icon} size={23} color={active ? colors.accent : colors.muted} />
        {badge > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 99 ? "99+" : String(badge)}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.tabLabel, active && { color: colors.accent }]}>{t.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", backgroundColor: colors.bg, flex: 1, justifyContent: "center" },
  headerBar: {
    backgroundColor: "rgba(9,9,11,0.96)",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  headerActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    position: "absolute",
    right: 16,
  },
  headerBrand: { alignItems: "center", flexDirection: "row", left: 16, position: "absolute" },
  searchBtn: {
    alignItems: "center",
    backgroundColor: "rgba(24,24,27,0.9)",
    borderColor: colors.border,
    borderRadius: 21,
    borderWidth: 1,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  avatarBtn: {
    borderColor: colors.accent,
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 1.5,
  },
  tabBar: {
    alignItems: "flex-end",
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
  tabBtn: { alignItems: "center", flex: 1, justifyContent: "flex-end" },
  tabLabel: { color: colors.muted, fontSize: 10, marginTop: 3 },
  badge: {
    alignItems: "center",
    backgroundColor: "#ef4444",
    borderRadius: 9,
    minWidth: 18,
    paddingHorizontal: 4,
    position: "absolute",
    right: -10,
    top: -6,
  },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  callOverlayBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    flex: 1,
    justifyContent: "center",
    padding: 22,
  },
  callOverlayCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: 420,
    padding: 18,
    width: "100%",
  },
  callOverlayTitle: { color: colors.text, fontSize: 20, fontWeight: "800" },
  callOverlaySub: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
  callOverlayTimer: { color: colors.info, fontSize: 13, fontWeight: "700", marginTop: 10 },
  callOverlayError: { color: colors.danger, fontSize: 13, marginTop: 10 },
  callOverlayActions: { flexDirection: "row", gap: 10, marginTop: 16 },
  callOverlayBtn: { alignItems: "center", borderRadius: 12, flex: 1, paddingVertical: 11 },
  callOverlayDecline: { backgroundColor: "rgba(239,68,68,0.18)", borderColor: "#ef4444", borderWidth: 1 },
  callOverlayAccept: { backgroundColor: colors.accent },
  callOverlayDeclineText: { color: "#ef4444", fontSize: 14, fontWeight: "800" },
  callOverlayAcceptText: { color: "#09090b", fontSize: 14, fontWeight: "800" },
  callOverlayDisabled: { opacity: 0.6 },
  callOverlayOpenChat: { color: colors.accent, fontSize: 13, fontWeight: "700", marginTop: 12, textAlign: "center" },
  plusBtn: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 27,
    elevation: 6,
    height: 54,
    justifyContent: "center",
    marginTop: -26,
    shadowColor: colors.accent,
    shadowOffset: { height: 3, width: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    width: 54,
  },
});
