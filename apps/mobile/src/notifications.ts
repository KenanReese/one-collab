import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { api } from "./api";

// Show notifications while the app is foregrounded too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Best-effort Expo push registration. Silently no-ops on simulators,
 * denied permissions, or environments without push support (e.g. Expo Go
 * on newer Android — use a dev build for real pushes there).
 */
export async function registerForPush(authToken: string) {
  try {
    if (!Device.isDevice) return;
    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== "granted") {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== "granted") return;
    const { data: pushToken } = await Notifications.getExpoPushTokenAsync();
    if (pushToken) await api.registerPushToken(authToken, pushToken);
  } catch {
    // Push is a nice-to-have; never block the app on it.
  }
}

export type IncomingCallPush = {
  callId: string;
  callType: "voice" | "video";
  chatUserId: string;
};

function parseIncomingCallData(data: Record<string, unknown> | null | undefined): IncomingCallPush | null {
  if (!data) return null;
  const callId = typeof data.callId === "string" ? data.callId : null;
  const callType = data.callType === "voice" || data.callType === "video" ? data.callType : null;
  const chatUserId = typeof data.chatUserId === "string" ? data.chatUserId : null;
  if (!callId || !callType || !chatUserId) return null;
  return { callId, callType, chatUserId };
}

function callFromNotification(notification: Notifications.Notification | null | undefined) {
  return parseIncomingCallData((notification?.request.content.data ?? null) as Record<string, unknown> | null);
}

function callFromResponse(response: Notifications.NotificationResponse | null | undefined) {
  return parseIncomingCallData((response?.notification.request.content.data ?? null) as Record<string, unknown> | null);
}

export function subscribeToIncomingCalls(onIncomingCall: (call: IncomingCallPush) => void) {
  const received = Notifications.addNotificationReceivedListener((notification) => {
    const incoming = callFromNotification(notification);
    if (incoming) onIncomingCall(incoming);
  });
  const responded = Notifications.addNotificationResponseReceivedListener((response) => {
    const incoming = callFromResponse(response);
    if (incoming) onIncomingCall(incoming);
  });
  Notifications.getLastNotificationResponseAsync().then((response) => {
    const incoming = callFromResponse(response);
    if (incoming) onIncomingCall(incoming);
  });
  return () => {
    received.remove();
    responded.remove();
  };
}
