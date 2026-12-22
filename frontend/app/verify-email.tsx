import { useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { looksLikeEmail, suggestEmail } from "@/src/email-suggest";

/** Asks for the 6-digit code the server e-mailed at signup.
 *  `next`: where to go afterwards (right after signup); without it the screen goes back.
 *  `reason`: what the user was trying to do when the app sent them here. */
export default function VerifyEmail() {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string; reason?: string }>();
  const { user, refreshUser } = useAuth();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // Typo in the address at signup: fix it here, the code goes to the new one.
  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  if (!user) return <Redirect href="/landing" />;

  const leave = () => {
    if (params.next) router.replace(params.next as any);
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const confirm = async () => {
    setError(null);
    if (!/^\d{6}$/.test(code)) { setError("O código tem 6 números"); return; }
    setBusy(true);
    try {
      await api.verifyEmail(code);
      await refreshUser();
      leave();
    } catch (err: any) {
      setError(err?.message || "Não foi possível confirmar o e-mail");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    setInfo(null);
    setSending(true);
    try {
      const res: any = await api.sendVerificationEmail();
      if (res?.email_verified) { await refreshUser(); leave(); return; }
      setInfo("Enviamos um novo código. Confira também a caixa de spam.");
      setCode("");
    } catch (err: any) {
      setError(err?.message || "Não foi possível enviar o código");
    } finally {
      setSending(false);
    }
  };

  const startEditEmail = () => {
    setError(null); setInfo(null);
    setNewEmail(user.email);
    setEditingEmail(true);
  };

  const saveEmail = async () => {
    setError(null);
    const email = newEmail.trim().toLowerCase();
    if (!looksLikeEmail(email)) { setError("Confira seu e-mail: ele não parece estar escrito certo."); return; }
    if (email === user.email) { setError("Esse já é o e-mail da sua conta. Digite o endereço certo."); return; }
    setSavingEmail(true);
    try {
      await api.changeEmail(email);
      await refreshUser();
      setEditingEmail(false);
      setCode("");
      setInfo(`E-mail corrigido. Enviamos um novo código para ${email}.`);
    } catch (err: any) {
      setError(err?.message || "Não foi possível trocar o e-mail");
      // The address may have changed even if the code did not go out: show the current one.
      if (err?.status === 502) { await refreshUser(); setEditingEmail(false); }
    } finally {
      setSavingEmail(false);
    }
  };
  const emailSuggestion = editingEmail ? suggestEmail(newEmail) : null;

  const why =
    params.reason === "apply" ? "Para se candidatar a vagas, confirme seu e-mail."
    : params.reason === "publish" ? "Para publicar vagas, confirme seu e-mail."
    : null;

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {!params.next && (
          <Pressable onPress={leave} style={styles.back} testID="verify-back">
            <Ionicons name="chevron-back" size={26} color={colors.brand} />
          </Pressable>
        )}
        <View style={styles.iconCircle}>
          <Ionicons name="mail-unread-outline" size={32} color={colors.brand} />
        </View>
        <Text style={styles.title}>Confirme seu e-mail</Text>
        {why && <Text style={styles.why}>{why}</Text>}
        <Text style={styles.sub}>
          Enviamos um código de 6 dígitos para <Text style={styles.email}>{user.email}</Text>. Digite o código abaixo.
        </Text>
        {!editingEmail ? (
          <Pressable onPress={startEditEmail} hitSlop={6} testID="verify-change-email">
            <Text style={styles.linkText}>E-mail errado? Corrigir e-mail</Text>
          </Pressable>
        ) : (
          <View testID="verify-email-edit">
            <Text style={styles.label}>E-mail certo</Text>
            <TextInput
              testID="verify-new-email"
              value={newEmail}
              onChangeText={setNewEmail}
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="voce@email.com"
              placeholderTextColor={colors.muted}
            />
            {emailSuggestion && (
              <Pressable onPress={() => setNewEmail(emailSuggestion)} hitSlop={6} style={{ marginTop: spacing.sm }}>
                <Text style={styles.linkText}>Você quis dizer {emailSuggestion}? Toque para corrigir.</Text>
              </Pressable>
            )}
            <View style={{ flexDirection: "row", gap: spacing.lg, marginTop: spacing.md }}>
              <Pressable onPress={saveEmail} disabled={savingEmail} testID="verify-save-email" hitSlop={6}>
                {savingEmail ? <ActivityIndicator color={colors.brand} /> : <Text style={styles.linkText}>Salvar e enviar código</Text>}
              </Pressable>
              <Pressable onPress={() => { setEditingEmail(false); setError(null); }} disabled={savingEmail} hitSlop={6}>
                <Text style={styles.laterText}>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        )}

        {info && <View style={styles.infoBox}><Text style={styles.infoText}>{info}</Text></View>}

        <Text style={styles.label}>Código</Text>
        <TextInput
          testID="verify-code"
          value={code}
          onChangeText={t => setCode(t.replace(/\D/g, "").slice(0, 6))}
          style={[styles.input, styles.codeInput]}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          placeholder="000000"
          placeholderTextColor={colors.muted}
          maxLength={6}
          returnKeyType="done"
          onSubmitEditing={confirm}
        />

        {error && <Text testID="verify-error" style={styles.error}>{error}</Text>}

        <Pressable
          testID="verify-submit"
          disabled={busy}
          onPress={confirm}
          style={({ pressed }) => [styles.cta, (pressed || busy) && { opacity: 0.85 }]}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Confirmar e-mail</Text>}
        </Pressable>

        <Pressable onPress={resend} disabled={sending} style={styles.link} testID="verify-resend">
          {sending
            ? <ActivityIndicator color={colors.brand} />
            : <Text style={styles.linkText}>Não recebeu? Enviar outro código</Text>}
        </Pressable>

        {params.next && (
          <Pressable onPress={leave} style={styles.link} testID="verify-later">
            <Text style={styles.laterText}>Fazer depois</Text>
          </Pressable>
        )}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.xl, paddingBottom: spacing["2xl"] },
  back: { alignSelf: "flex-start", marginBottom: spacing.md, padding: 4 },
  iconCircle: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: colors.brandTertiary,
    alignItems: "center", justifyContent: "center", marginBottom: spacing.lg, marginTop: spacing.md,
  },
  title: { fontSize: 28, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  why: { fontSize: 15, color: colors.onSurface, marginTop: spacing.sm, fontWeight: "500" },
  sub: { fontSize: 15, color: colors.muted, marginTop: spacing.xs, marginBottom: spacing.md, lineHeight: 21 },
  email: { color: colors.onSurface, fontWeight: "500" },
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginBottom: spacing.xs, marginTop: spacing.md, fontWeight: "500" },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: 14, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
  },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: "center", fontWeight: "500" },
  infoBox: { backgroundColor: colors.brandTertiary, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.xs },
  infoText: { color: colors.onBrandTertiary, fontSize: 13, lineHeight: 19 },
  error: { color: colors.error, marginTop: spacing.md, fontSize: 13 },
  cta: {
    marginTop: spacing.xl, backgroundColor: colors.brand, paddingVertical: 16,
    borderRadius: radius.pill, alignItems: "center",
  },
  ctaText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  link: { alignItems: "center", marginTop: spacing.lg, padding: spacing.sm },
  linkText: { color: colors.brand, fontSize: 14, fontWeight: "500" },
  laterText: { color: colors.muted, fontSize: 14 },
});
