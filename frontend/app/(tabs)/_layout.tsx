import { Tabs, Redirect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/src/auth-context";
import { colors } from "@/src/theme";
import { View, ActivityIndicator, Platform } from "react-native";

export default function TabsLayout() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }
  if (!user) return <Redirect href="/landing" />;

  // Freelancers must verify CAC before accessing the app
  if (user.profile_type === "freelancer" && !user.cac_verified) {
    return <Redirect href="/cac-verification" />;
  }

  const isCompany = user.profile_type === "company";

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: Platform.OS === "ios" ? 88 : 64,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "500" },
      }}
    >
      <Tabs.Screen
        name="discover"
        options={{
          title: isCompany ? "Minhas vagas" : "Descobrir",
          tabBarIcon: ({ color, size }) => <Ionicons name="compass-outline" color={color as string} size={size} />,
          tabBarButtonTestID: "tab-discover",
        }}
      />
      <Tabs.Screen
        name="board"
        options={{
          title: "Painel",
          tabBarIcon: ({ color, size }) => <Ionicons name="newspaper-outline" color={color as string} size={size} />,
          tabBarButtonTestID: "tab-board",
        }}
      />
      <Tabs.Screen
        name="new"
        options={{
          title: "Nova vaga",
          tabBarIcon: ({ color, size }) => <Ionicons name="add-circle" color={colors.brandPrimary} size={size + 6} />,
          tabBarButtonTestID: "tab-new",
          href: isCompany ? "/(tabs)/new" : null,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: "Mensagens",
          tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles-outline" color={color as string} size={size} />,
          tabBarButtonTestID: "tab-messages",
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Perfil",
          tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" color={color as string} size={size} />,
          tabBarButtonTestID: "tab-profile",
        }}
      />
    </Tabs>
  );
}
