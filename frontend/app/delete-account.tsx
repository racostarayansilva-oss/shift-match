import { useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { confirmAction } from "@/src/dialogs";
import { resetTo } from "@/src/nav";

export default function DeleteAccount() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCompany = user?.profile_type === "company";
  const lost = isCompany
    ? ["Seu perfil e dados de contato", "Todas as vagas que você publicou", "As candidaturas e conversas dessas vagas", "As avaliações que você recebeu"]
    : ["Seu perfil e dados de contato", "Sua CAC validada (será preciso enviar de novo)", "Suas candidaturas e conversas", "As avaliações que você recebeu"];

  const doDelete = async () => {
    setError(null);
    if (!password) { setError("Digite sua senha para confirmar"); return; }
    const ok = await confirmAction(
      "Excluir conta",
      "Esta ação não pode ser desfeita. Deseja mesmo excluir sua conta?",
      "Excluir",
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.deleteAccount(password);
      await logout();
      resetTo("/landing");
    } catch (e: any) {
      setError(e?.message || "Não foi possível excluir a conta");
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.back} testID="delete-back">
          <Ionicons name="chevron-back" size={26} color={colors.brand} />
        </Pressable>
        <Text style={styles.title}>Excluir conta</Text>
        <Text style={styles.sub}>Sua conta {user?.email ? `(${user.email}) ` : ""}será apagada de forma definitiva.</Text>

        <View style={styles.box}>
          <Text style={styles.boxTitle}>O que será apagado</Text>
          {lost.map(item => (
            <View key={item} style={styles.item}>
              <Ionicons name="close-circle" size={16} color={colors.error} />
              <Text style={styles.itemText}>{item}</Text>
            </View>
          ))}
          <Text style={styles.note}>
            Pagamentos já feitos ficam guardados como registro financeiro, como exige a lei. Avaliações que você fez
            continuam visíveis, mas sem o seu nome.
          </Text>
        </View>

        <Text style={styles.label}>Digite sua senha para confirmar</Text>
        <View style={styles.passwordWrap}>
          <TextInput
            testID="delete-password"
            value={password}
            onChangeText={setPassword}
            style={[styles.input, styles.passwordInput]}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Sua senha"
            placeholderTextColor={colors.muted}
          />
          <Pressable
            onPress={() => setShowPassword(v => !v)}
            style={styles.eyeBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? "Ocultar senha" : "Mostrar senha"}
          >
            <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={22} color={colors.muted} />
          </Pressable>
        </View>

        {error && <Text testID="delete-error" style={styles.error}>{error}</Text>}

        <Pressable
          testID="delete-confirm"
          disabled={busy}
          onPress={doDelete}
          style={({ pressed }) => [styles.cta, (pressed || busy) && { opacity: 0.85 }]}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Excluir minha conta</Text>}
        </Pressable>
        <Pressable onPress={() => router.back()} style={styles.cancel} disabled={busy}>
          <Text style={styles.cancelText}>Cancelar</Text>
        </Pressable>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.xl, paddingBottom: spacing["2xl"] },
  back: { alignSelf: "flex-start", marginBottom: spacing.md, padding: 4 },
  title: { fontSize: 28, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  sub: { fontSize: 15, color: colors.muted, marginTop: spacing.xs, marginBottom: spacing.lg, lineHeight: 21 },
  box: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    padding: spacing.lg, gap: spacing.sm, backgroundColor: colors.surfaceSecondary,
  },
  boxTitle: { fontSize: 14, fontWeight: "500", color: colors.onSurface, marginBottom: 2 },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  itemText: { fontSize: 14, color: colors.onSurfaceSecondary, flex: 1 },
  note: { fontSize: 12, color: colors.muted, marginTop: spacing.xs, lineHeight: 17 },
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginBottom: spacing.xs, marginTop: spacing.xl, fontWeight: "500" },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: 14, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
  },
  passwordWrap: { justifyContent: "center" },
  passwordInput: { paddingRight: 52 },
  eyeBtn: { position: "absolute", right: 0, height: "100%", width: 48, alignItems: "center", justifyContent: "center" },
  error: { color: colors.error, marginTop: spacing.md, fontSize: 13 },
  cta: {
    marginTop: spacing.xl, backgroundColor: colors.error, paddingVertical: 16,
    borderRadius: radius.pill, alignItems: "center",
  },
  ctaText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  cancel: { alignItems: "center", marginTop: spacing.md, padding: spacing.sm },
  cancelText: { color: colors.brand, fontSize: 15, fontWeight: "500" },
});
