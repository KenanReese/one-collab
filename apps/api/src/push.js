/**
 * Expo push notifications — fire-and-forget. Users register their Expo push
 * token from the app; anything without a valid token is silently skipped.
 */
export async function sendPush(user, title, body, data = {}) {
  const token = user?.pushToken;
  if (!token || !/^(ExponentPushToken|ExpoPushToken)\[/.test(token)) return;
  try {
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: token, title, body, data, sound: "default" }),
    });
  } catch (err) {
    console.warn("Push failed:", err.message);
  }
}
