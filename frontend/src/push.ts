import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { router } from "expo-router";
import { api } from "./api";

// Show notifications that arrive while the app is open, too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let currentToken: string | null = null;

/** Ask permission, get this device's Expo push token and send it to the server.
 *  Never throws: without permission (or without Firebase on Android) the app just has no push. */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === "web" || !Device.isDevice) return;
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Avisos do Shift Match",
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== "granted") return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    currentToken = data;
    await api.savePushToken(data, Platform.OS);
  } catch (e) {
    console.warn("Push registration failed", e);
  }
}

/** On logout, stop sending this account's notifications to this phone. */
export async function unregisterPush(): Promise<void> {
  if (!currentToken) return;
  try {
    await api.deletePushToken(currentToken);
  } catch {}
  currentToken = null;
}

/** Tapping a notification opens the screen it is about (also when the tap launched the app).
 *  `refreshUser` runs first: a notification usually means the account changed (CAC approved,
 *  e-mail confirmed elsewhere), and the screens decide where to send the user from it. */
export function listenForNotificationTaps(refreshUser: () => Promise<void>): () => void {
  if (Platform.OS === "web") return () => {};
  const open = async (response: Notifications.NotificationResponse | null) => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url !== "string" || !url.startsWith("/")) return;
    await refreshUser();
    // The CAC screen is where an unverified freelancer already is: replace it, do not stack a second one.
    if (url === "/cac-verification") router.replace(url as any);
    else router.push(url as any);
  };
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    // Cleared so the same tap does not reopen that screen on every launch.
    Notifications.clearLastNotificationResponse();
    setTimeout(() => open(last), 500);
  }
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}
