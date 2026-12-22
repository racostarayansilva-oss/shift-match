import { useState, useRef, useEffect } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, Linking, Animated, Easing, TextInput, ActivityIndicator,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { colors, spacing, radius, shadow } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";
import { VerifyEmailBanner } from "@/src/components/VerifyEmailBanner";
import { resetTo } from "@/src/nav";

type Phase = "instructions" | "uploading" | "validating" | "approved" | "rejected" | "pending";

const STEPS = [
  {
    icon: "globe-outline" as const,
    title: "Acesse o Gov.br",
    desc: 'Vá ao site oficial: gov.br/antecedentes e faça login com sua conta Gov.br.',
  },
  {
    icon: "document-text-outline" as const,
    title: "Emita a certidão",
    desc: "Preencha seus dados e solicite a emissão da Certidão de Antecedentes Criminais.",
  },
  {
    icon: "download-outline" as const,
    title: "Baixe em PDF",
    desc: "Após a emissão, baixe o documento em formato PDF no seu celular ou computador.",
  },
  {
    icon: "cloud-upload-outline" as const,
    title: "Envie aqui",
    desc: "Faça o upload do PDF abaixo para que possamos validar sua certidão automaticamente.",
  },
];

const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

function isValidCpf(cpf: string) {
  const d = onlyDigits(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const n of [9, 10]) {
    let total = 0;
    for (let i = 0; i < n; i++) total += Number(d[i]) * (n + 1 - i);
    if (((total * 10) % 11) % 10 !== Number(d[n])) return false;
  }
  return true;
}

function formatCpf(cpf: string) {
  const d = onlyDigits(cpf).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

function PulsingDot({ delay = 0 }: { delay?: number }) {
  const anim = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 600, delay, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.3, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim, delay]);
  return (
    <Animated.View style={[styles.dot, { opacity: anim }]} />
  );
}

function LoadingAnimation() {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: true })
    ).start();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View style={styles.loadingContainer}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Ionicons name="shield-checkmark" size={64} color={colors.brand} />
      </Animated.View>
      <Text style={styles.loadingTitle}>Validando seu documento...</Text>
      <View style={styles.dotsRow}>
        <PulsingDot delay={0} />
        <PulsingDot delay={200} />
        <PulsingDot delay={400} />
      </View>
      <Text style={styles.loadingSub}>Isso pode levar alguns segundos</Text>
    </View>
  );
}

export default function CacVerification() {
  const router = useRouter();
  const { user, refreshUser, logout } = useAuth();
  const signOut = async () => { await logout(); resetTo("/landing"); };
  // Wrong account or waiting on review: the freelancer must always be able to leave.
  const signOutButton = (
    <Pressable testID="cac-logout" onPress={signOut} style={styles.logoutBtn} hitSlop={8}>
      <Ionicons name="log-out-outline" size={18} color={colors.muted} />
      <Text style={styles.logoutText}>Sair</Text>
    </Pressable>
  );
  const [phase, setPhase] = useState<Phase>(user?.cac_status === "pending_review" ? "pending" : "instructions");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  // The CAC is compared against these, so the user must be able to fix them here
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [cpf, setCpf] = useState(formatCpf(user?.cpf || ""));
  const [savingData, setSavingData] = useState(false);
  const dataChanged =
    fullName.trim() !== (user?.full_name || "") || onlyDigits(cpf) !== onlyDigits(user?.cpf || "");

  useEffect(() => {
    setFullName(user?.full_name || "");
    setCpf(formatCpf(user?.cpf || ""));
  }, [user?.full_name, user?.cpf]);

  const saveData = async () => {
    setError(null);
    if (!fullName.trim()) { setError("Digite seu nome completo"); return; }
    if (!isValidCpf(cpf)) { setError("CPF inválido. Confira os números."); return; }
    setSavingData(true);
    try {
      await api.updateProfile({ full_name: fullName.trim(), cpf: onlyDigits(cpf) });
      await refreshUser();
    } catch (e: any) {
      setError(e?.message || "Não foi possível salvar seus dados");
    } finally {
      setSavingData(false);
    }
  };

  // A reviewer refused it while waiting: go back to the upload screen, which shows the reason.
  useEffect(() => {
    if (user?.cac_status === "rejected") setPhase((p) => (p === "pending" ? "instructions" : p));
  }, [user?.cac_status]);

  // If already verified, skip to app. Not while the success screen is up: it has its own button.
  useEffect(() => {
    if (user?.cac_verified && phase !== "approved") {
      router.replace("/(tabs)/discover");
    }
  }, [user?.cac_verified, phase, router]);

  // A second tap while the file picker is opening would make it throw.
  const picking = useRef(false);
  const pickAndUpload = async () => {
    if (picking.current) return;
    setError(null);
    if (dataChanged) { setError("Salve seus dados antes de enviar o PDF."); return; }
    if (!isValidCpf(user?.cpf || "")) { setError("Cadastre um CPF válido antes de enviar o PDF."); return; }
    picking.current = true;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) return;

      const file = res.assets[0];

      // Check extension - some devices might not include .pdf
      const fname = (file.name || "").toLowerCase();
      const mtype = (file.mimeType || "").toLowerCase();
      const isPdf = fname.endsWith(".pdf") || mtype.includes("pdf");

      if (!isPdf) {
        setError("Formato inválido. Envie apenas arquivos PDF.");
        return;
      }

      setPhase("validating");

      const data = await api.uploadCac(file.uri, file.name || "documento.pdf");
      setResult(data);

      if (data.approved) {
        await refreshUser();
        setPhase("approved");
      } else if (data.pending_review) {
        await refreshUser();
        setPhase("pending");
      } else {
        setPhase("rejected");
      }
    } catch (e: any) {
      const msg = e?.message || "Erro ao enviar o documento";
      if (msg.includes("PDF")) {
        setError(msg);
        setPhase("instructions");
      } else {
        setResult({ reason: msg });
        setPhase("rejected");
      }
    } finally {
      picking.current = false;
    }
  };

  const openSupport = () => {
    Linking.openURL("mailto:shiftmatch1@gmail.com?subject=Suporte%20CAC%20-%20Shift%20Match");
  };

  const checkReview = async () => {
    setChecking(true);
    try {
      await refreshUser();
    } finally {
      setChecking(false);
    }
  };

  const goToApp = () => {
    router.replace("/(tabs)/discover");
  };

  // ---------- RENDER ----------

  if (phase === "validating") {
    return (
      <SafeAreaView style={styles.root}>
        <LoadingAnimation />
      </SafeAreaView>
    );
  }

  if (phase === "approved") {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.resultContainer}>
          <View style={styles.successCircle}>
            <Ionicons name="checkmark-circle" size={80} color={colors.success} />
          </View>
          <Text style={styles.resultTitle}>Documento validado com sucesso!</Text>
          <Text style={styles.resultSub}>
            Sua Certidão de Antecedentes Criminais foi verificada. Sua conta está liberada.
          </Text>
          {result?.document_name ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoLabel}>Nome no documento</Text>
              <Text style={styles.infoValue}>{result.document_name}</Text>
            </View>
          ) : null}
          <Pressable testID="cac-continue" onPress={goToApp} style={styles.ctaBtn}>
            <Text style={styles.ctaText}>Acessar a plataforma</Text>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (phase === "pending") {
    return (
      <SafeAreaView style={styles.root}>
      {signOutButton}
        <ScrollView contentContainerStyle={styles.resultContainer}>
          <View style={styles.successCircle}>
            <Ionicons name="time" size={80} color={colors.warning} />
          </View>
          <Text style={styles.resultTitle}>Documento em análise</Text>
          <Text style={styles.resultSub}>
            Não conseguimos validar sua certidão automaticamente, então nossa equipe vai conferir.
            Isso costuma levar até 1 dia útil. Volte aqui para ver o resultado.
          </Text>
          <VerifyEmailBanner text="Enquanto espera, confirme o código que enviamos para o seu e-mail." style={{ alignSelf: "stretch" }} />
          {result?.reason ? (
            <View style={styles.reasonCard}>
              <Ionicons name="information-circle-outline" size={18} color={colors.warning} />
              <Text style={styles.reasonText}>{result.reason}</Text>
            </View>
          ) : null}
          <Pressable testID="cac-check-review" onPress={checkReview} disabled={checking} style={styles.ctaBtn}>
            {checking ? <ActivityIndicator color="#fff" /> : <Ionicons name="refresh" size={18} color="#fff" />}
            <Text style={styles.ctaText}>Atualizar status</Text>
          </Pressable>
          <Pressable testID="cac-send-other" onPress={() => { setPhase("instructions"); setError(null); }} style={styles.supportBtn}>
            <Ionicons name="document-attach-outline" size={18} color={colors.brand} />
            <Text style={styles.supportText}>Enviar outro documento</Text>
          </Pressable>
          <Pressable testID="cac-support-pending" onPress={openSupport} style={styles.supportBtn}>
            <Ionicons name="mail-outline" size={18} color={colors.brand} />
            <Text style={styles.supportText}>Falar com o suporte</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (phase === "rejected") {
    return (
      <SafeAreaView style={styles.root}>
      {signOutButton}
        <ScrollView contentContainerStyle={styles.resultContainer}>
          <View style={styles.errorCircle}>
            <Ionicons name="close-circle" size={80} color={colors.error} />
          </View>
          <Text style={styles.resultTitle}>Não foi possível validar seu documento.</Text>
          <Text style={styles.resultSub}>
            Verifique se você enviou a Certidão de Antecedentes Criminais correta, em formato PDF.
            Se o problema continuar, entre em contato com nosso suporte.
          </Text>
          {result?.reason ? (
            <View style={styles.reasonCard}>
              <Ionicons name="information-circle-outline" size={18} color={colors.warning} />
              <Text style={styles.reasonText}>{result.reason}</Text>
            </View>
          ) : null}
          <Pressable testID="cac-retry" onPress={() => { setPhase("instructions"); setError(null); }} style={styles.ctaBtn}>
            <Ionicons name="refresh" size={18} color="#fff" />
            <Text style={styles.ctaText}>Tentar novamente</Text>
          </Pressable>
          <Pressable testID="cac-support" onPress={openSupport} style={styles.supportBtn}>
            <Ionicons name="mail-outline" size={18} color={colors.brand} />
            <Text style={styles.supportText}>Entrar em contato com o suporte</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------- INSTRUCTIONS PHASE ----------
  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      {signOutButton}
      <KeyboardAwareScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bottomOffset={24}>
        <View style={styles.headerIcon}>
          <Ionicons name="shield-checkmark" size={48} color={colors.brand} />
        </View>
        <Text style={styles.title}>Verificação de Antecedentes</Text>
        <Text style={styles.subtitle}>
          Para sua segurança e a de nossos parceiros, precisamos validar sua Certidão de Antecedentes Criminais (CAC).
        </Text>

        <VerifyEmailBanner text="Digite o código que enviamos para o seu e-mail." />

        {user?.cac_status === "rejected" && user?.cac_review_note ? (
          <View style={styles.reasonCard} testID="cac-review-note">
            <Ionicons name="close-circle-outline" size={18} color={colors.error} />
            <Text style={styles.reasonText}>
              Sua última certidão foi recusada: {user.cac_review_note}. Corrija e envie novamente.
            </Text>
          </View>
        ) : null}

        <View style={styles.stepsCard}>
          <Text style={styles.stepsTitle}>Como obter sua certidão</Text>
          {STEPS.map((step, i) => (
            <View key={i} style={styles.stepRow}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.stepHeaderRow}>
                  <Ionicons name={step.icon} size={16} color={colors.brandPrimary} />
                  <Text style={styles.stepTitle}>{step.title}</Text>
                </View>
                <Text style={styles.stepDesc}>{step.desc}</Text>
              </View>
            </View>
          ))}
        </View>

        <Pressable
          testID="cac-link-govbr"
          onPress={() => Linking.openURL("https://www.gov.br/pt-br/servicos/emitir-certidao-de-antecedentes-criminais")}
          style={styles.linkBtn}
        >
          <Ionicons name="open-outline" size={16} color={colors.brand} />
          <Text style={styles.linkText}>Abrir site do Gov.br</Text>
        </Pressable>

        <View style={styles.dataCard}>
          <Text style={styles.stepsTitle}>Seus dados</Text>
          <Text style={styles.dataHint}>
            Precisam ser exatamente iguais aos da certidão (nome completo e CPF).
          </Text>
          <Text style={styles.label}>Nome completo</Text>
          <TextInput
            testID="cac-full-name"
            value={fullName}
            onChangeText={setFullName}
            style={styles.input}
            placeholder="Nome completo, como na certidão"
            placeholderTextColor={colors.muted}
          />
          <Text style={styles.label}>CPF</Text>
          <TextInput
            testID="cac-cpf"
            value={cpf}
            onChangeText={(v) => setCpf(formatCpf(v))}
            style={styles.input}
            placeholder="000.000.000-00"
            placeholderTextColor={colors.muted}
            keyboardType="numeric"
            maxLength={14}
          />
          {dataChanged && (
            <Pressable testID="cac-save-data" onPress={saveData} disabled={savingData} style={styles.saveBtn}>
              {savingData
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.uploadBtnText}>Salvar dados</Text>}
            </Pressable>
          )}
        </View>

        <View style={styles.uploadSection}>
          <Ionicons name="cloud-upload" size={36} color={colors.brand} />
          <Text style={styles.uploadTitle}>Envie seu PDF</Text>
          <Text style={styles.uploadSub}>Aceita apenas arquivo PDF (máx. 10 MB)</Text>

          {error && (
            <View style={styles.errorBanner}>
              <Ionicons name="warning" size={16} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Pressable testID="cac-upload-btn" onPress={pickAndUpload} style={styles.uploadBtn}>
            <Ionicons name="document-attach" size={20} color="#fff" />
            <Text style={styles.uploadBtnText}>Selecionar PDF</Text>
          </Pressable>
        </View>

        <Pressable testID="cac-delete-account" onPress={() => router.push("/delete-account")} style={styles.deleteLink}>
          <Text style={styles.deleteLinkText}>Excluir minha conta</Text>
        </Pressable>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.xl, paddingBottom: 60 },
  deleteLink: { alignSelf: "center", marginTop: spacing.xl, padding: spacing.sm },
  deleteLinkText: { color: colors.muted, fontSize: 13, textDecorationLine: "underline" },

  // Header
  headerIcon: { alignItems: "center", marginTop: spacing.lg, marginBottom: spacing.md },
  title: { fontSize: 24, fontWeight: "500", color: colors.brand, textAlign: "center", letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: colors.muted, textAlign: "center", marginTop: spacing.sm, lineHeight: 20, paddingHorizontal: spacing.md },

  // Steps
  stepsCard: {
    marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary, ...shadow.soft,
  },
  stepsTitle: { fontSize: 16, fontWeight: "500", color: colors.brand, marginBottom: spacing.md },
  stepRow: { flexDirection: "row", gap: spacing.md, marginBottom: spacing.lg },
  stepNum: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: colors.brand,
    alignItems: "center", justifyContent: "center",
  },
  stepNumText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  stepHeaderRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepTitle: { fontSize: 14, fontWeight: "500", color: colors.onSurface },
  stepDesc: { fontSize: 13, color: colors.muted, marginTop: 3, lineHeight: 18 },

  // Link
  linkBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm,
    marginTop: spacing.md, paddingVertical: 12, borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.brand,
  },
  linkText: { fontSize: 14, color: colors.brand, fontWeight: "500" },

  // Personal data
  dataCard: {
    marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary, ...shadow.soft,
  },
  dataHint: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginBottom: spacing.xs, marginTop: spacing.md, fontWeight: "500" },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: 14, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surface,
  },
  saveBtn: {
    alignItems: "center", justifyContent: "center", marginTop: spacing.lg,
    backgroundColor: colors.brand, paddingVertical: 14, borderRadius: radius.pill,
  },

  // Upload section
  uploadSection: {
    marginTop: spacing["2xl"], alignItems: "center", padding: spacing.xl,
    borderRadius: radius.lg, borderWidth: 2, borderStyle: "dashed", borderColor: colors.border,
  },
  uploadTitle: { fontSize: 16, fontWeight: "500", color: colors.brand, marginTop: spacing.sm },
  uploadSub: { fontSize: 12, color: colors.muted, marginTop: 4 },
  uploadBtn: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    marginTop: spacing.lg, backgroundColor: colors.brand, paddingHorizontal: 24, paddingVertical: 14,
    borderRadius: radius.pill,
  },
  uploadBtnText: { color: "#fff", fontSize: 15, fontWeight: "500" },

  // Error
  errorBanner: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    marginTop: spacing.md, paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: "#fef2f2", borderRadius: radius.md, borderWidth: 1, borderColor: "#fecaca",
  },
  errorText: { flex: 1, fontSize: 13, color: colors.error },

  // Loading
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  loadingTitle: { fontSize: 20, fontWeight: "500", color: colors.brand, marginTop: spacing.xl, textAlign: "center" },
  loadingSub: { fontSize: 13, color: colors.muted, marginTop: spacing.sm },
  dotsRow: { flexDirection: "row", gap: 8, marginTop: spacing.lg },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandPrimary },

  // Result
  resultContainer: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  successCircle: { marginBottom: spacing.lg },
  errorCircle: { marginBottom: spacing.lg },
  resultTitle: { fontSize: 22, fontWeight: "500", color: colors.brand, textAlign: "center", letterSpacing: -0.3 },
  resultSub: { fontSize: 14, color: colors.muted, textAlign: "center", marginTop: spacing.sm, lineHeight: 20, paddingHorizontal: spacing.md },
  infoCard: {
    marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary, alignItems: "center",
  },
  infoLabel: { fontSize: 12, color: colors.muted },
  infoValue: { fontSize: 16, color: colors.onSurface, fontWeight: "500", marginTop: 4 },
  reasonCard: {
    flexDirection: "row", alignItems: "flex-start", gap: spacing.sm,
    marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.md,
    backgroundColor: "#fffbeb", borderWidth: 1, borderColor: "#fde68a",
  },
  reasonText: { flex: 1, fontSize: 13, color: colors.onSurface, lineHeight: 19 },

  // Buttons
  ctaBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm,
    marginTop: spacing["2xl"], backgroundColor: colors.brand, paddingVertical: 16,
    paddingHorizontal: 32, borderRadius: radius.pill,
  },
  ctaText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  supportBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm,
    marginTop: spacing.lg, paddingVertical: 14, paddingHorizontal: 24,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.brand,
  },
  supportText: { fontSize: 14, color: colors.brand, fontWeight: "500" },
  logoutBtn: {
    flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-end",
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
  },
  logoutText: { fontSize: 14, color: colors.muted, fontWeight: "500" },
});
