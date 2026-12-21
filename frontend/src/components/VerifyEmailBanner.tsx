import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { useAuth, needsEmailConfirmation } from "@/src/auth-context";

/** The way back to the code screen for whoever tapped "Fazer depois". Renders nothing once confirmed. */
export function VerifyEmailBanner({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  const { user } = useAuth();
  if (!needsEmailConfirmation(user)) return null;
  return (
    <Pressable testID="verify-email-banner" onPress={() => router.push("/verify-email")} style={[styles.banner, style]}>
      <Ionicons name="mail-unread-outline" size={20} color={colors.onBrandTertiary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Confirme seu e-mail</Text>
        <Text style={styles.sub}>{text}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.onBrandTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md,
    backgroundColor: colors.brandTertiary, borderRadius: radius.md, padding: spacing.md,
  },
  title: { fontSize: 14, fontWeight: "500", color: colors.onBrandTertiary },
  sub: { fontSize: 12, color: colors.onBrandTertiary, marginTop: 2 },
});
