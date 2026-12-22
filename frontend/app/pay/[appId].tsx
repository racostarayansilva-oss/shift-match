import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Pressable, Platform, Linking } from "react-native";
import { WebView } from "react-native-webview";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";
import { formatMoney } from "@/src/money";

type Phase = "loading" | "checkout" | "checking" | "success" | "error";
type Charge = { payment_id: string; invoice_url: string; status: string; amount: number; currency: string };

// How often the open payment link is checked; Pix is confirmed within seconds.
const POLL_MS = 5000;
// After paying, InfinitePay sends the payer to this API page, which confirms the payment.
const RETURN_PATH = "/payments/infinitepay/return/";

const STATUS_MESSAGES: Record<string, string> = {
  expired: "O link de pagamento venceu. Toque em \"Tentar novamente\" para gerar outro.",
  cancelled: "Este link de pagamento foi substituído. Toque em \"Tentar novamente\".",
  failed: "O valor pago não confere com o do turno. Fale com o suporte do Shift Match.",
};

export default function PayScreen() {
  const { appId, name } = useLocalSearchParams<{ appId: string; name?: string }>();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [charge, setCharge] = useState<Charge | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const doneRef = useRef(false);

  const start = useCallback(async () => {
    setPhase("loading");
    doneRef.current = false;
    try {
      const res: any = await api.createCharge(appId as string);
      if (!res.invoice_url) throw new Error("Link de pagamento indisponível");
      setCharge(res);
      setPhase("checkout");
    } catch (e: any) {
      setErrorMsg(e?.message || "Não foi possível iniciar o pagamento");
      setPhase("error");
    }
  }, [appId]);

  // Create (or reuse) the payment link once on mount
  useEffect(() => { start(); }, [start]);

  const check = useCallback(async (manual: boolean) => {
    if (!charge || doneRef.current) return;
    if (manual) setPhase("checking");
    try {
      const res: any = await api.chargeStatus(charge.payment_id);
      if (res.status === "paid") {
        doneRef.current = true;
        setPhase("success");
      } else if (res.status !== "pending") {
        doneRef.current = true;
        setErrorMsg(STATUS_MESSAGES[res.status] || "Pagamento não concluído. Status: " + res.status);
        setPhase("error");
      } else if (manual) {
        setPhase("checkout");
      }
    } catch (e: any) {
      if (manual) {
        setErrorMsg(e?.message || "Falha ao confirmar o pagamento");
        setPhase("error");
      }
    }
  }, [charge]);

  // Poll while the link is open, so payment is detected without leaving the screen.
  useEffect(() => {
    if (phase !== "checkout") return;
    const t = setInterval(() => check(false), POLL_MS);
    return () => clearInterval(t);
  }, [phase, check]);

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn} testID="pay-close">
          <Ionicons name="close" size={22} color={colors.brand} />
        </Pressable>
        <Text style={styles.headerTitle}>Pagamento</Text>
        <View style={{ width: 40 }} />
      </View>

      {phase === "loading" && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.centerText}>Preparando pagamento…</Text>
        </View>
      )}

      {(phase === "checkout" || phase === "checking") && charge && (
        <View style={{ flex: 1 }}>
          {Platform.OS === "web" ? (
            // On the web the checkout opens in a new tab (payment pages often refuse iframes).
            <View style={styles.center}>
              <Ionicons name="open-outline" size={36} color={colors.brand} />
              <Text style={styles.title}>Pague pela InfinitePay</Text>
              <Text style={styles.centerText}>
                O pagamento (Pix ou cartão) abre em uma nova aba. Depois de pagar, volte aqui: a confirmação aparece sozinha.
              </Text>
              <Pressable testID="pay-open-invoice" onPress={() => Linking.openURL(charge.invoice_url)} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Abrir pagamento</Text>
              </Pressable>
            </View>
          ) : (
            <WebView
              testID="payment-webview"
              source={{ uri: charge.invoice_url }}
              onNavigationStateChange={(nav) => { if (nav.url.includes(RETURN_PATH)) check(true); }}
              // Pix and card checkout may hand off to a bank or wallet app (intent://, bank schemes):
              // a WebView cannot open those, the phone can.
              onShouldStartLoadWithRequest={(req) => {
                if (/^(https?|about|data|blob):/i.test(req.url)) return true;
                Linking.openURL(req.url).catch(() => {});
                return false;
              }}
              startInLoadingState
              renderLoading={() => (
                <View style={[styles.center, StyleSheet.absoluteFill]}>
                  <ActivityIndicator color={colors.brand} />
                </View>
              )}
              style={{ flex: 1 }}
            />
          )}
          <View style={styles.footer}>
            <Pressable testID="pay-check" onPress={() => check(true)} disabled={phase === "checking"} style={styles.footerBtn}>
              {phase === "checking"
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.primaryBtnText}>Já paguei</Text>}
            </Pressable>
          </View>
        </View>
      )}

      {phase === "success" && charge && (
        <View style={styles.center}>
          <View style={[styles.badge, { backgroundColor: colors.success }]}>
            <Ionicons name="checkmark" size={36} color="#fff" />
          </View>
          <Text style={styles.title}>Pagamento concluído!</Text>
          <Text style={styles.centerText}>
            R$ {formatMoney(charge.amount)} pago{name ? ` para ${name}` : ""}.
          </Text>
          <Pressable testID="pay-done" onPress={() => router.back()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Concluir</Text>
          </Pressable>
        </View>
      )}

      {phase === "error" && (
        <View style={styles.center}>
          <View style={[styles.badge, { backgroundColor: colors.error }]}>
            <Ionicons name="close" size={36} color="#fff" />
          </View>
          <Text style={styles.title}>Ops!</Text>
          <Text style={styles.centerText}>{errorMsg}</Text>
          <Pressable onPress={() => start()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Tentar novamente</Text>
          </Pressable>
          <Pressable onPress={() => router.back()} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Voltar</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 16, fontWeight: "500", color: colors.brand },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  centerText: { fontSize: 14, color: colors.muted, textAlign: "center" },
  title: { fontSize: 20, fontWeight: "500", color: colors.brand, marginTop: spacing.sm },
  badge: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  footer: { padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider },
  footerBtn: {
    backgroundColor: colors.brand, paddingVertical: 14, borderRadius: radius.pill, alignItems: "center",
  },
  primaryBtn: {
    backgroundColor: colors.brand, paddingVertical: 14, paddingHorizontal: spacing.xl,
    borderRadius: radius.pill, marginTop: spacing.md, minWidth: 200, alignItems: "center",
  },
  primaryBtnText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  secondaryBtn: { paddingVertical: 10, paddingHorizontal: spacing.xl },
  secondaryBtnText: { color: colors.muted, fontSize: 14, fontWeight: "500" },
});
