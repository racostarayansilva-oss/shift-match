import { useState } from "react";
import {
  View, Text, StyleSheet, Pressable, TextInput,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Keyboard, TouchableWithoutFeedback, Alert, Linking,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { colors, spacing, radius } from "@/src/theme";
import { useAuth } from "@/src/auth-context";
import { api } from "@/src/api";
import { Logo } from "@/src/components/Logo";

export default function AuthScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const initialMode = params.mode === "login" ? "login" : "signup";
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [profileType, setProfileType] = useState<"company" | "freelancer">("freelancer");
  // On iOS, force freelancer-only signup (Apple Guideline 3.1.1)
  const effectiveType = (mode === "signup" && Platform.OS === "ios") ? "freelancer" : profileType;
  const [cpf, setCpf] = useState("");
  const [avatarBase64, setAvatarBase64] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { login, signup } = useAuth();

  const applyImage = (res: ImagePicker.ImagePickerResult) => {
    if (!res.canceled && res.assets?.[0]?.base64) setAvatarBase64(res.assets[0].base64);
  };
  const handleDenied = (perm: ImagePicker.PermissionResponse, label: string) => {
    if (!perm.canAskAgain) {
      Alert.alert("Permissão necessária", `Ative o acesso à ${label} nas configurações.`, [
        { text: "Cancelar", style: "cancel" },
        { text: "Abrir configurações", onPress: () => Linking.openSettings() },
      ]);
    }
  };
  const pickImage = async (from: "camera" | "library") => {
    try {
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true,
      };
      if (from === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return handleDenied(perm, "câmera");
        applyImage(await ImagePicker.launchCameraAsync(opts));
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return handleDenied(perm, "galeria");
        applyImage(await ImagePicker.launchImageLibraryAsync(opts));
      }
    } catch {
      Alert.alert("Erro", "Não foi possível abrir a imagem.");
    }
  };
  const chooseImage = () => {
    Alert.alert("Foto de perfil", "Escolha a origem da imagem", [
      { text: "Tirar foto", onPress: () => pickImage("camera") },
      { text: "Escolher da galeria", onPress: () => pickImage("library") },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  const submit = async () => {
    setError(null);
    if (!email || !password) { setError("Preencha email e senha"); return; }
    if (mode === "signup" && !fullName) { setError("Digite seu nome"); return; }
    if (mode === "signup" && effectiveType === "freelancer" && !cpf.trim()) { setError("Digite seu CPF"); return; }
    setSubmitting(true);
    try {
      if (mode === "signup") {
        await signup(email.trim(), password, fullName.trim(), effectiveType, effectiveType === "freelancer" ? cpf.trim() : undefined);
        // Save avatar if selected
        if (avatarBase64) {
          try { await api.updateProfile({ avatar_base64: avatarBase64 }); } catch {}
        }
        if (effectiveType === "freelancer") {
          router.replace("/cac-verification");
        } else {
          router.replace("/(tabs)/discover");
        }
      } else {
        await login(email.trim(), password);
        router.replace("/(tabs)/discover");
      }
    } catch (e: any) {
      setError(e?.message || "Erro ao autenticar");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Pressable onPress={() => router.back()} style={styles.back} testID="auth-back">
              <Ionicons name="chevron-back" size={26} color={colors.brand} />
            </Pressable>
            <Logo size={56} style={{ marginBottom: spacing.md, marginLeft: -6 }} />
            <Text style={styles.title}>{mode === "signup" ? "Criar conta" : "Bem-vindo(a)"}</Text>
            <Text style={styles.sub}>
              {mode === "signup" ? "Comece agora a encontrar turnos ou talentos." : "Faça login para continuar."}
            </Text>

            {mode === "signup" && (
              <>
                {/* On iOS, only freelancer signup is allowed (Apple Guideline 3.1.1) */}
                {Platform.OS !== "ios" && (
                  <>
                    <Text style={styles.label}>Tipo de conta</Text>
                    <View style={styles.typeRow}>
                      <Pressable
                        testID="type-freelancer"
                        onPress={() => setProfileType("freelancer")}
                        style={[styles.typeCard, profileType === "freelancer" && styles.typeCardActive]}
                      >
                        <Ionicons name="person" size={20} color={profileType === "freelancer" ? colors.brandPrimary : colors.muted} />
                        <Text style={[styles.typeText, profileType === "freelancer" && styles.typeTextActive]}>Freelancer</Text>
                        <Text style={styles.typeSub}>Quero pegar turnos</Text>
                      </Pressable>
                      <Pressable
                        testID="type-company"
                        onPress={() => setProfileType("company")}
                        style={[styles.typeCard, profileType === "company" && styles.typeCardActive]}
                      >
                        <Ionicons name="business" size={20} color={profileType === "company" ? colors.brandPrimary : colors.muted} />
                        <Text style={[styles.typeText, profileType === "company" && styles.typeTextActive]}>Empresa</Text>
                        <Text style={styles.typeSub}>Quero contratar</Text>
                      </Pressable>
                    </View>
                  </>
                )}

                {/* Avatar picker */}
                <Pressable onPress={chooseImage} style={styles.avatarPicker} testID="signup-avatar">
                  <View style={styles.avatarCircle}>
                    {avatarBase64 ? (
                      <Image source={{ uri: `data:image/jpeg;base64,${avatarBase64}` }} style={styles.avatarImg} contentFit="cover" />
                    ) : (
                      <Ionicons name="person" size={32} color={colors.muted} />
                    )}
                    <View style={styles.cameraBadge}>
                      <Ionicons name="camera" size={14} color="#fff" />
                    </View>
                  </View>
                  <Text style={styles.avatarHint}>Adicionar foto de perfil</Text>
                </Pressable>

                <Text style={styles.label}>{effectiveType === "company" ? "Nome da empresa" : "Nome completo"}</Text>
                <TextInput
                  testID="auth-name"
                  value={fullName}
                  onChangeText={setFullName}
                  style={styles.input}
                  placeholder={effectiveType === "company" ? "Ex.: Café Bela Vista" : "Nome completo, como no documento"}
                  placeholderTextColor={colors.muted}
                />

                {effectiveType === "freelancer" && (
                  <>
                    <Text style={styles.label}>CPF</Text>
                    <TextInput
                      testID="auth-cpf"
                      value={cpf}
                      onChangeText={setCpf}
                      style={styles.input}
                      placeholder="000.000.000-00"
                      placeholderTextColor={colors.muted}
                      keyboardType="numeric"
                      maxLength={14}
                    />
                  </>
                )}
              </>
            )}

            <Text style={styles.label}>Email</Text>
            <TextInput
              testID="auth-email"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="voce@email.com"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.label}>Senha</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                testID="auth-password"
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
                testID="auth-password-toggle"
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eyeBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Ocultar senha" : "Mostrar senha"}
              >
                <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={22} color={colors.muted} />
              </Pressable>
            </View>

            {error && <Text testID="auth-error" style={styles.error}>{error}</Text>}

            <Pressable
              testID="auth-submit"
              disabled={submitting}
              onPress={submit}
              style={({ pressed }) => [styles.cta, (pressed || submitting) && { opacity: 0.85 }]}
            >
              {submitting
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.ctaText}>{mode === "signup" ? "Criar conta" : "Entrar"}</Text>}
            </Pressable>

            <Pressable
              testID="auth-toggle"
              onPress={() => { setMode(mode === "signup" ? "login" : "signup"); setError(null); }}
              style={styles.toggle}
            >
              <Text style={styles.toggleText}>
                {mode === "signup" ? "Já tem conta? Entrar" : "Não tem conta? Criar"}
              </Text>
            </Pressable>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.xl, paddingBottom: spacing["2xl"] },
  back: { alignSelf: "flex-start", marginBottom: spacing.md, padding: 4 },
  title: { fontSize: 28, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  sub: { fontSize: 15, color: colors.muted, marginTop: spacing.xs, marginBottom: spacing.xl },
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginBottom: spacing.xs, marginTop: spacing.md, fontWeight: "500" },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: 14, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
  },
  passwordWrap: { justifyContent: "center" },
  passwordInput: { paddingRight: 52 },
  eyeBtn: { position: "absolute", right: 0, height: "100%", width: 48, alignItems: "center", justifyContent: "center" },
  typeRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xs },
  avatarPicker: { alignItems: "center", marginTop: spacing.lg, marginBottom: spacing.sm },
  avatarCircle: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: colors.surfaceSecondary,
    alignItems: "center", justifyContent: "center", overflow: "hidden",
    borderWidth: 2, borderColor: colors.border,
  },
  avatarImg: { width: "100%", height: "100%" },
  cameraBadge: {
    position: "absolute", bottom: 0, right: 0, width: 26, height: 26, borderRadius: 13,
    backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: colors.surface,
  },
  avatarHint: { fontSize: 13, color: colors.brand, fontWeight: "500", marginTop: spacing.sm },
  typeCard: {
    flex: 1, padding: spacing.lg, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: radius.md, backgroundColor: colors.surfaceSecondary, gap: 4,
  },
  typeCardActive: { borderColor: colors.brandPrimary, backgroundColor: colors.brandTertiary },
  typeText: { fontSize: 15, fontWeight: "500", color: colors.onSurface, marginTop: spacing.xs },
  typeTextActive: { color: colors.brand },
  typeSub: { fontSize: 12, color: colors.muted },
  error: { color: colors.error, marginTop: spacing.md, fontSize: 13 },
  cta: {
    marginTop: spacing.xl, backgroundColor: colors.brand, paddingVertical: 16,
    borderRadius: radius.pill, alignItems: "center",
  },
  ctaText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  toggle: { alignItems: "center", marginTop: spacing.lg },
  toggleText: { color: colors.brand, fontSize: 14, fontWeight: "500" },
});
