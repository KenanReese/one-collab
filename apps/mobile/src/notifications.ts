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
