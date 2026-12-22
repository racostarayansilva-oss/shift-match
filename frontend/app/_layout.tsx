import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { LogBox, StatusBar } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { AuthProvider, useAuth } from "@/src/auth-context";
import { listenForNotificationTaps } from "@/src/push";
import { resetTo } from "@/src/nav";

LogBox.ignoreAllLogs(true);

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useIconFonts();

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync();
    }
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <AuthProvider>
            <StatusBar barStyle="dark-content" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#ffffff" } }} />
            <NotificationTaps />
            <SessionGuard />
          </AuthProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

/** Opens the screen a tapped notification is about, but only once the session is known:
 *  earlier, the start screen's redirect would replace it. */
function NotificationTaps() {
  const { user, loading, refreshUser } = useAuth();
  const ready = !loading && !!user;
  useEffect(() => (ready ? listenForNotificationTaps(refreshUser) : undefined), [ready, refreshUser]);
  return null;
}

/** The server stopped accepting this session (password changed on another phone, account
 *  deleted): go back to the start instead of leaving screens that only show empty lists. */
function SessionGuard() {
  const { sessionEnded } = useAuth();
  useEffect(() => { if (sessionEnded) resetTo("/landing"); }, [sessionEnded]);
  return null;
}
