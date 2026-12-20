import { useCallback, useEffect, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, ActivityIndicator, TextInput, Linking, RefreshControl, Platform,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius, shadow } from "@/src/theme";
import { notify } from "@/src/dialogs";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";

type Attempt = {
  id: string;
  user_name?: string;
  user_cpf?: string;
  user_email?: string;
  reason?: string;
  ai_result?: { document_name?: string; document_cpf?: string; reason?: string } | null;
  created_at: string;
};

const formatCpf = (d?: string) =>
  (d || "").replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") || "—";

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

export default function AdminCac() {
  const router = useRouter();
  const { user } = useAuth();
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res: any = await api.adminCacPending();
      setAttempts(res.attempts || []);
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Não foi possível carregar a fila");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openPdf = async (id: string) => {
    // On the web the tab must open during the tap itself, or the browser blocks it as a pop-up.
    const tab = Platform.OS === "web" && typeof window !== "undefined" ? window.open("", "_blank") : null;
    try {
      const url = await api.adminCacFileUrl(id);
      if (tab) tab.location.href = url;
      else await Linking.openURL(url);
    } catch (e: any) {
      tab?.close();
      notify("Erro", e?.message || "Não foi possível abrir o documento");
    }
  };

  const decide = async (id: string, approve: boolean) => {
    const note = (notes[id] || "").trim();
    if (!approve && !note) {
      notify("Motivo obrigatório", "Escreva o motivo da recusa. O freelancer vai ver essa mensagem.");
      return;
    }
    setBusy(id);
    try {
      await api.adminCacDecision(id, approve, note || undefined);
      setAttempts((list) => list.filter((a) => a.id !== id));
    } catch (e: any) {
      notify("Erro", e?.message || "Não foi possível salvar a decisão");
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn} testID="admin-cac-back">
          <Ionicons name="chevron-back" size={24} color={colors.brand} />
        </Pressable>
        <Text style={styles.headerTitle}>Revisar CACs</Text>
        <View style={{ width: 40 }} />
      </View>

      {!user?.is_admin ? (
        <View style={styles.center}><Text style={styles.muted}>Acesso apenas para administradores.</Text></View>
      ) : loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} /></View>
      ) : (
        <KeyboardAwareScrollView bottomOffset={24}
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        >
          {error && <Text style={styles.error}>{error}</Text>}
          {!error && attempts.length === 0 && (
            <View style={styles.empty}>
              <Ionicons name="checkmark-done-circle-outline" size={48} color={colors.success} />
              <Text style={styles.muted}>Nenhuma CAC aguardando revisão.</Text>
            </View>
          )}
          {attempts.map((a) => (
            <View key={a.id} style={styles.card} testID={`admin-cac-${a.id}`}>
              <Text style={styles.name}>{a.user_name || "—"}</Text>
              <Text style={styles.muted}>CPF cadastrado: {formatCpf(a.user_cpf)}</Text>
              {!!a.user_email && <Text style={styles.muted}>{a.user_email}</Text>}
              <Text style={styles.muted}>Enviada em {formatDate(a.created_at)}</Text>

              <View style={styles.reasonBox}>
                <Text style={styles.reasonTitle}>Por que veio para revisão</Text>
                <Text style={styles.reasonText}>{a.reason || "—"}</Text>
                {a.ai_result ? (
                  <Text style={styles.reasonText}>
                    IA leu: {a.ai_result.document_name || "sem nome"} · CPF {a.ai_result.document_cpf || "não encontrado"}
                  </Text>
                ) : null}
              </View>

              <Pressable onPress={() => openPdf(a.id)} style={styles.outlineBtn} testID={`admin-cac-open-${a.id}`}>
                <Ionicons name="document-text-outline" size={18} color={colors.brand} />
                <Text style={styles.outlineText}>Ver PDF</Text>
              </Pressable>

              <TextInput
                value={notes[a.id] || ""}
                onChangeText={(v) => setNotes((n) => ({ ...n, [a.id]: v }))}
                placeholder="Motivo da recusa (o freelancer verá)"
                placeholderTextColor={colors.muted}
                style={styles.input}
                multiline
              />

              <View style={styles.actions}>
                <Pressable
                  onPress={() => decide(a.id, false)}
                  disabled={busy === a.id}
                  style={[styles.actionBtn, { backgroundColor: colors.error }]}
                  testID={`admin-cac-reject-${a.id}`}
                >
                  <Text style={styles.actionText}>Recusar</Text>
                </Pressable>
                <Pressable
                  onPress={() => decide(a.id, true)}
                  disabled={busy === a.id}
                  style={[styles.actionBtn, { backgroundColor: colors.success }]}
                  testID={`admin-cac-approve-${a.id}`}
                >
                  {busy === a.id ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionText}>Aprovar</Text>}
                </Pressable>
              </View>
            </View>
          ))}
        </KeyboardAwareScrollView>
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
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  scroll: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 60 },
  empty: { alignItems: "center", gap: spacing.sm, marginTop: spacing["2xl"] },
  error: { color: colors.error, textAlign: "center" },
  card: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceSecondary, gap: 4, ...shadow.soft },
  name: { fontSize: 16, fontWeight: "500", color: colors.onSurface },
  muted: { fontSize: 13, color: colors.muted },
  reasonBox: {
    marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md,
    backgroundColor: "#fffbeb", borderWidth: 1, borderColor: "#fde68a", gap: 4,
  },
  reasonTitle: { fontSize: 12, fontWeight: "600", color: colors.onSurface },
  reasonText: { fontSize: 13, color: colors.onSurface, lineHeight: 18 },
  outlineBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm,
    marginTop: spacing.md, paddingVertical: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.brand,
  },
  outlineText: { fontSize: 14, color: colors.brand, fontWeight: "500" },
  input: {
    marginTop: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: 10, minHeight: 44, fontSize: 14,
    color: colors.onSurface, backgroundColor: colors.surface,
  },
  actions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.md },
  actionBtn: { flex: 1, paddingVertical: 14, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  actionText: { color: "#fff", fontSize: 15, fontWeight: "500" },
});
