import { useState } from "react";
import {
  View, Text, StyleSheet, Keyboard, TouchableWithoutFeedback, Pressable,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth, needsEmailConfirmation } from "@/src/auth-context";
import { GigForm } from "@/src/components/GigForm";

export default function NewGig() {
  const router = useRouter();
  const { user } = useAuth();
  // Remounting the form clears it after a successful publish.
  const [formKey, setFormKey] = useState(0);

  if (user?.profile_type !== "company") {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.centered}>
          <Ionicons name="lock-closed-outline" size={48} color={colors.borderStrong} />
          <Text style={styles.lockTitle}>Área da empresa</Text>
          <Text style={styles.lockSub}>Apenas contas de empresa podem publicar vagas.</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (needsEmailConfirmation(user)) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.centered}>
          <Ionicons name="mail-unread-outline" size={48} color={colors.borderStrong} />
          <Text style={styles.lockTitle}>Confirme seu e-mail</Text>
          <Text style={styles.lockSub}>Para publicar vagas, digite o código que enviamos para {user?.email}.</Text>
          <Pressable
            testID="new-verify-email"
            onPress={() => router.push({ pathname: "/verify-email", params: { reason: "publish" } })}
            style={styles.lockCta}
          >
            <Text style={styles.lockCtaText}>Confirmar e-mail</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Text style={styles.h1}>Nova vaga</Text>
            <Text style={styles.h1Sub}>Publique um turno em minutos</Text>
            <GigForm
              key={formKey}
              submitLabel="Publicar vaga"
              onSubmit={async (payload) => {
                await api.createGig(payload);
                setFormKey(k => k + 1);
                router.replace("/(tabs)/board");
              }}
            />
          </KeyboardAwareScrollView>
        </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.xl, paddingBottom: 120 },
  h1: { fontSize: 26, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  h1Sub: { fontSize: 13, color: colors.muted, marginTop: 2, marginBottom: spacing.sm },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.xl },
  lockTitle: { fontSize: 18, color: colors.onSurface, fontWeight: "500", marginTop: spacing.md },
  lockSub: { fontSize: 13, color: colors.muted, textAlign: "center" },
  lockCta: {
    marginTop: spacing.lg, backgroundColor: colors.brand, paddingVertical: 14, paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
  },
  lockCtaText: { color: "#fff", fontSize: 15, fontWeight: "500" },
});
