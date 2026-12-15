import { Platform } from "react-native";
import RNCallKeep from "react-native-callkeep";

const isSupported = Platform.OS === "ios" || Platform.OS === "android";
let isSetup = false;

export async function setupNativeCalling() {
  if (!isSupported || isSetup) return isSetup;
  try {
    await RNCallKeep.setup({
      ios: {
        appName: "One Collab",
        supportsVideo: true,
        includesCallsInRecents: false,
        maximumCallGroups: "1",
        maximumCallsPerCallGroup: "1",
      },
      android: {
        alertTitle: "Phone account permission",
        alertDescription: "One Collab needs phone account access to show incoming calls.",
        cancelButton: "Cancel",
        okButton: "Allow",
        additionalPermissions: ["android.permission.READ_PHONE_STATE"],
        foregroundService: {
          channelId: "com.kenanr.onecollab.calls",
          channelName: "One Collab Calls",
          notificationTitle: "One Collab call in progress",
        },
      },
    });
    if (Platform.OS === "android") {
      RNCallKeep.setAvailable(true);
    }
    isSetup = true;
  } catch {
    isSetup = false;
  }
  return isSetup;
}

export function showNativeIncomingCall(callId: string, label: string, hasVideo: boolean) {
  if (!isSetup) return;
  try {
    RNCallKeep.displayIncomingCall(callId, "One Collab", label, "generic", hasVideo);
  } catch {
    // Keep in-app modal as fallback.
  }
}

export function endNativeCall(callId: string) {
  if (!isSetup) return;
  try {
    RNCallKeep.endCall(callId);
  } catch {
    // no-op
  }
}

export function bringAppToForeground() {
  if (!isSetup || Platform.OS !== "android") return;
  try {
    RNCallKeep.backToForeground();
  } catch {
    // no-op
  }
}

export function subscribeToNativeCallActions(onAnswer: (callId: string) => void, onEnd: (callId: string) => void) {
  if (!isSetup) {
    return () => {};
  }
  const answerSub = RNCallKeep.addEventListener("answerCall", ({ callUUID }) => onAnswer(callUUID));
  const endSub = RNCallKeep.addEventListener("endCall", ({ callUUID }) => onEnd(callUUID));
  return () => {
    answerSub.remove();
    endSub.remove();
  };
}
