import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Pressable } from "react-native";
import { WebView, WebViewNavigation } from "react-native-webview";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";

type Phase = "loading" | "checkout" | "capturing" | "success" | "cancelled" | "error";

export default function PayScreen() {
  const { appId, name } = useLocalSearchParams<{ appId: string; name?: string }>();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [order, setOrder] = useState<{
    approve_url: string; order_id: string; return_url: string; cancel_url: string; amount: number; currency: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const handledRef = useRef(false);

  const start = useCallback(async () => {
    setPhase("loading");
    handledRef.current = false;
    try {
      const res: any = await api.createPaypalOrder(appId as string);
      if (!res.approve_url) throw new Error("Link de pagamento indisponível");
      setOrder(res);
      setPhase("checkout");
    } catch (e: any) {
      setErrorMsg(e?.message || "Não foi possível iniciar o pagamento");
      setPhase("error");
    }
  }, [appId]);

  // Fetch order once on mount
  useEffect(() => { start(); }, [start]);

  const capture = useCallback(async (orderId: string) => {
    setPhase("capturing");
    try {
      const res: any = await api.capturePaypalOrder(orderId);
      if (res.status === "paid") setPhase("success");
      else { setErrorMsg("Pagamento não concluído. Status: " + res.status); setPhase("error"); }
    } catch (e: any) {
      setErrorMsg(e?.message || "Falha ao confirmar o pagamento");
      setPhase("error");
    }
  }, []);

  const onNav = useCallback((navState: WebViewNavigation) => {
    if (!order || handledRef.current) return;
    const url = navState.url || "";
    if (url.startsWith(order.return_url)) {
      handledRef.current = true;
      capture(order.order_id);
    } else if (url.startsWith(order.cancel_url)) {
      handledRef.current = true;
      setPhase("cancelled");
    }
  }, [order, capture]);

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn} testID="pay-close">
          <Ionicons name="close" size={22} color={colors.brand} />
        </Pressable>
        <Text style={styles.headerTitle}>Pagamento PayPal</Text>
        <View style={{ width: 40 }} />
      </View>

      {phase === "loading" && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.centerText}>Preparando pagamento…</Text>
        </View>
      )}

      {phase === "checkout" && order && (
        <WebView
          testID="paypal-webview"
          source={{ uri: order.approve_url }}
          onNavigationStateChange={onNav}
          startInLoadingState
          renderLoading={() => (
            <View style={[styles.center, StyleSheet.absoluteFillObject]}>
              <ActivityIndicator color={colors.brand} />
            </View>
          )}
          style={{ flex: 1 }}
        />
      )}

      {phase === "capturing" && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.centerText}>Confirmando pagamento…</Text>
        </View>
      )}

      {phase === "success" && order && (
        <View style={styles.center}>
          <View style={[styles.badge, { backgroundColor: colors.success }]}>
            <Ionicons name="checkmark" size={36} color="#fff" />
          </View>
          <Text style={styles.title}>Pagamento concluído!</Text>
          <Text style={styles.centerText}>
            {order.currency} {order.amount.toFixed(2)} pago{name ? ` para ${name}` : ""}.
          </Text>
          <Pressable testID="pay-done" onPress={() => router.back()} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Concluir</Text>
          </Pressable>
        </View>
      )}

      {phase === "cancelled" && (
        <View style={styles.center}>
          <View style={[styles.badge, { backgroundColor: colors.warning }]}>
            <Ionicons name="alert" size={36} color="#fff" />
          </View>
          <Text style={styles.title}>Pagamento cancelado</Text>
          <Text style={styles.centerText}>Você cancelou o pagamento no PayPal.</Text>
          <Pressable onPress={start} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Tentar novamente</Text>
          </Pressable>
          <Pressable onPress={() => router.back()} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Voltar</Text>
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
          <Pressable onPress={start} style={styles.primaryBtn}>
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
  primaryBtn: {
    backgroundColor: colors.brand, paddingVertical: 14, paddingHorizontal: spacing.xl,
    borderRadius: radius.pill, marginTop: spacing.md, minWidth: 200, alignItems: "center",
  },
  primaryBtnText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  secondaryBtn: { paddingVertical: 10, paddingHorizontal: spacing.xl },
  secondaryBtnText: { color: colors.muted, fontSize: 14, fontWeight: "500" },
});
