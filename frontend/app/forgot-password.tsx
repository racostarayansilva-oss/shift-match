import { useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { resetTo } from "@/src/nav";

type Step = "email" | "code";

export default function ForgotPassword() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { loginWithToken } = useAuth();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(params.email || "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const sendCode = async () => {
    setError(null);
    setInfo(null);
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) { setError("Digite um e-mail válido"); return; }
    setBusy(true);
    try {
      await api.forgotPassword(e);
      setEmail(e);
      setStep("code");
      setInfo(`Se existir uma conta com ${e}, enviamos um código de 6 dígitos. Confira também o spam.`);
    } catch (err: any) {
      setError(err?.message || "Não foi possível enviar o código");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) { setError("O código tem 6 números"); return; }
    if (password.length < 6) { setError("A nova senha precisa de pelo menos 6 caracteres"); return; }
    if (password !== confirm) { setError("As senhas não são iguais"); return; }
    setBusy(true);
    try {
      const res: any = await api.resetPassword(email, code.trim(), password);
      await loginWithToken(res.access_token, res.user);
      resetTo("/");
    } catch (err: any) {
      setError(err?.message || "Não foi possível trocar a senha");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => (step === "code" ? setStep("email") : router.back())} style={styles.back} testID="forgot-back">
          <Ionicons name="chevron-back" size={26} color={colors.brand} />
        </Pressable>
        <Text style={styles.title}>{step === "email" ? "Esqueci minha senha" : "Criar nova senha"}</Text>
        <Text style={styles.sub}>
          {step === "email"
            ? "Digite o e-mail da sua conta. Vamos enviar um código para você criar uma nova senha."
            : "Digite o código que chegou no seu e-mail e escolha a nova senha."}
        </Text>

        {step === "email" ? (
          <>
            <Text style={styles.label}>E-mail</Text>
            <TextInput
              testID="forgot-email"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="voce@email.com"
              placeholderTextColor={colors.muted}
              returnKeyType="send"
              onSubmitEditing={sendCode}
            />
          </>
        ) : (
          <>
            {info && <View style={styles.infoBox}><Text style={styles.infoText}>{info}</Text></View>}
            <Text style={styles.label}>Código</Text>
            <TextInput
              testID="forgot-code"
              value={code}
              onChangeText={t => setCode(t.replace(/\D/g, "").slice(0, 6))}
              style={[styles.input, styles.codeInput]}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              placeholder="000000"
              placeholderTextColor={colors.muted}
              maxLength={6}
            />
            <Text style={styles.label}>Nova senha</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                testID="forgot-password"
                value={password}
                onChangeText={setPassword}
                style={[styles.input, styles.passwordInput]}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Mínimo 6 caracteres"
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
            <Text style={styles.label}>Repita a nova senha</Text>
            <TextInput
              testID="forgot-confirm"
              value={confirm}
              onChangeText={setConfirm}
              style={styles.input}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Mesma senha"
              placeholderTextColor={colors.muted}
            />
          </>
        )}

        {error && <Text testID="forgot-error" style={styles.error}>{error}</Text>}

        <Pressable
          testID="forgot-submit"
          disabled={busy}
          onPress={step === "email" ? sendCode : reset}
          style={({ pressed }) => [styles.cta, (pressed || busy) && { opacity: 0.85 }]}
        >
          {busy
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.ctaText}>{step === "email" ? "Enviar código" : "Salvar nova senha"}</Text>}
        </Pressable>

        {step === "code" && (
          <Pressable onPress={sendCode} disabled={busy} style={styles.link} testID="forgot-resend">
            <Text style={styles.linkText}>Não recebeu? Enviar outro código</Text>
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
  title: { fontSize: 28, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  sub: { fontSize: 15, color: colors.muted, marginTop: spacing.xs, marginBottom: spacing.lg, lineHeight: 21 },
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginBottom: spacing.xs, marginTop: spacing.md, fontWeight: "500" },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: 14, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
  },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: "center", fontWeight: "500" },
  passwordWrap: { justifyContent: "center" },
  passwordInput: { paddingRight: 52 },
  eyeBtn: { position: "absolute", right: 0, height: "100%", width: 48, alignItems: "center", justifyContent: "center" },
  infoBox: {
    backgroundColor: colors.brandTertiary, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.xs,
  },
  infoText: { color: colors.onBrandTertiary, fontSize: 13, lineHeight: 19 },
  error: { color: colors.error, marginTop: spacing.md, fontSize: 13 },
  cta: {
    marginTop: spacing.xl, backgroundColor: colors.brand, paddingVertical: 16,
    borderRadius: radius.pill, alignItems: "center",
  },
  ctaText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  link: { alignItems: "center", marginTop: spacing.lg, padding: spacing.sm },
  linkText: { color: colors.brand, fontSize: 14, fontWeight: "500" },
});
