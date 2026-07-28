import { View, ActivityIndicator } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "@/src/auth-context";
import { colors } from "@/src/theme";
import { Logo } from "@/src/components/Logo";

export default function Index() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, gap: 24 }}>
        <Logo size={96} />
        <ActivityIndicator size="small" color={colors.brand} />
      </View>
    );
  }

  if (!user) return <Redirect href="/landing" />;
  return <Redirect href="/(tabs)/discover" />;
}
