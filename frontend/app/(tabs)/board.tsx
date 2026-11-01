import { useCallback, useMemo, useState } from "react";
import {
  View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, RefreshControl, Alert, Platform, ScrollView,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius, shadow } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";

type Filter = { key: string; label: string };

const COMPANY_FILTERS: Filter[] = [
  { key: "all", label: "Todas" },
  { key: "open", label: "Abertas" },
  { key: "applicants", label: "Com candidatos" },
  { key: "confirmed", label: "Confirmadas" },
  { key: "completed", label: "Concluídas" },
  { key: "history", label: "Histórico" },
];
const FREELANCER_FILTERS: Filter[] = [
  { key: "all", label: "Todas" },
  { key: "applied", label: "Candidatei" },
  { key: "approved", label: "Aprovado" },
  { key: "rejected", label: "Rejeitado" },
  { key: "history", label: "Histórico" },
];

const GIG_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  open: { label: "Aberta", color: colors.brand, bg: colors.brandTertiary },
  applicants: { label: "Candidatos", color: "#1d4ed8", bg: "#dbeafe" },
  confirmed: { label: "Confirmada", color: "#047857", bg: "#d1fae5" },
  completed: { label: "Concluída", color: "#6d28d9", bg: "#ede9fe" },
  history: { label: "Histórico", color: colors.muted, bg: colors.surfaceTertiary },
};
const APP_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  applied: { label: "Candidatura enviada", color: "#1d4ed8", bg: "#dbeafe" },
  approved: { label: "Aprovado", color: "#047857", bg: "#d1fae5" },
  rejected: { label: "Não selecionado", color: "#b91c1c", bg: "#fee2e2" },
  history: { label: "Histórico", color: colors.muted, bg: colors.surfaceTertiary },
};
const NEXT: Record<string, string | null> = {
  open: "applicants", applicants: "confirmed", confirmed: "completed", completed: "history", history: null,
};

/** Alert.alert has no buttons on web, so confirmations use the browser dialog there. */
function confirmAction(title: string, message: string, confirmLabel: string): Promise<boolean> {
  if (Platform.OS === "web") {
    return Promise.resolve(typeof window !== "undefined" && window.confirm(`${title}\n\n${message}`));
  }
  return new Promise(resolve => {
    Alert.alert(title, message, [
      { text: "Cancelar", style: "cancel", onPress: () => resolve(false) },
      { text: confirmLabel, style: "destructive", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

function notify(title: string, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
}

export default function Panel() {
  const { user } = useAuth();
  const router = useRouter();
  const isCompany = user?.profile_type === "company";
  const [gigs, setGigs] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  const [pendingReviews, setPendingReviews] = useState<string[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if (isCompany) {
        const res: any = await api.companyApplications();
        setGigs(res.gigs || []);
        setApps(res.applications || []);
      } else {
        setApps(await api.myApplications());
      }
      try {
        const p: any[] = await api.pendingReviews();
        setPendingReviews(p.map(x => x.id));
      } catch {}
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e?.message || "Não foi possível carregar o painel");
    } finally { setLoading(false); setRefreshing(false); }
  }, [isCompany]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const applicantsOf = useCallback(
    (gigId: string) => apps.filter(a => a.gig_id === gigId && a.status !== "history"),
    [apps],
  );

  const stats = useMemo(() => {
    if (isCompany) {
      return [
        { label: "Ativas", value: gigs.filter(g => g.status !== "history" && g.status !== "completed").length },
        { label: "Candidatos", value: apps.filter(a => a.status === "applied").length },
        { label: "Concluídas", value: gigs.filter(g => g.status === "completed" || g.status === "history").length },
      ];
    }
    return [
      { label: "Enviadas", value: apps.filter(a => a.status === "applied").length },
      { label: "Aprovadas", value: apps.filter(a => a.status === "approved").length },
      { label: "Concluídas", value: apps.filter(a => a.status === "history").length },
    ];
  }, [isCompany, gigs, apps]);

  const items = isCompany
    ? gigs.filter(g => filter === "all" || g.status === filter)
    : apps.filter(a => filter === "all" || a.status === filter);

  const advanceGig = async (gig: any) => {
    const next = NEXT[gig.status];
    if (!next) return;
    setBusyId(gig.id);
    try { await api.updateGigStatus(gig.id, next); await load(); }
    catch (e: any) { notify("Erro", e?.message || "Não foi possível mudar o status"); }
    finally { setBusyId(null); }
  };

  const deleteGig = async (gig: any) => {
    const count = apps.filter(a => a.gig_id === gig.id).length;
    const ok = await confirmAction(
      "Excluir vaga?",
      count > 0
        ? `"${gig.title}" e ${count} candidatura${count > 1 ? "s" : ""} (com as conversas) serão apagadas. Isso não pode ser desfeito.`
        : `"${gig.title}" será apagada. Isso não pode ser desfeito.`,
      "Excluir",
    );
    if (!ok) return;
    setBusyId(gig.id);
    try {
      await api.deleteGig(gig.id);
      setGigs(prev => prev.filter(g => g.id !== gig.id));
      setApps(prev => prev.filter(a => a.gig_id !== gig.id));
    } catch (e: any) {
      notify("Não foi possível excluir", e?.message || "Tente novamente");
    } finally { setBusyId(null); }
  };

  const finishShift = async (app: any) => {
    setBusyId(app.id);
    try { await api.updateAppStatus(app.id, "history"); await load(); }
    catch (e: any) { notify("Erro", e?.message || "Não foi possível concluir o turno"); }
    finally { setBusyId(null); }
  };

  const renderGigPost = (g: any) => {
    const st = GIG_STATUS[g.status] || GIG_STATUS.open;
    const applicants = applicantsOf(g.id);
    const next = NEXT[g.status];
    const busy = busyId === g.id;
    const reviewable = apps.filter(a => a.gig_id === g.id && a.status === "history" && pendingReviews.includes(a.id));
    return (
      <View style={styles.post} testID={`post-${g.id}`}>
        <PostHeader
          name={g.company_name || user?.company_name || user?.full_name || "Empresa"}
          avatar={g.company_logo || user?.avatar_base64}
          time={g.created_at}
          status={st}
        />
        <Pressable onPress={() => router.push({ pathname: "/gig/[id]", params: { id: g.id } })} testID={`post-open-${g.id}`}>
          <Cover gig={g} />
          <View style={styles.postBody}>
            <Text style={styles.postTitle} numberOfLines={2}>{g.title}</Text>
            {!!g.description && <Text style={styles.postDesc} numberOfLines={2}>{g.description}</Text>}
            <View style={styles.metaRow}>
              <Meta icon="calendar-outline" text={formatDate(g.gig_date)} />
              <Meta icon="time-outline" text={g.hours} />
              <Meta icon="location-outline" text={g.location} />
            </View>
            <Text style={styles.pay}>R$ {Number(g.pay).toFixed(2).replace(".", ",")}</Text>
          </View>
        </Pressable>

        <View style={styles.engageRow}>
          <Pressable
            style={styles.engageItem}
            onPress={() => router.push({ pathname: "/gig/[id]", params: { id: g.id } })}
            testID={`post-applicants-${g.id}`}
          >
            <Ionicons name="people-outline" size={16} color={colors.brand} />
            <Text style={styles.engageText}>
              {applicants.length === 0 ? "Nenhum candidato" : `${applicants.length} candidato${applicants.length > 1 ? "s" : ""}`}
            </Text>
          </Pressable>
          {next && (
            <Pressable style={styles.advanceBtn} onPress={() => advanceGig(g)} disabled={busy} testID={`post-advance-${g.id}`}>
              <Text style={styles.advanceText}>Mover para {GIG_STATUS[next].label}</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.brand} />
            </Pressable>
          )}
        </View>

        {reviewable.map(a => (
          <Pressable
            key={a.id}
            testID={`review-freelancer-${a.id}`}
            onPress={() => router.push({ pathname: "/review/[appId]", params: { appId: a.id, name: a.freelancer_name, gigTitle: g.title } })}
            style={styles.reviewBtn}
          >
            <Ionicons name="star" size={14} color="#fff" />
            <Text style={styles.reviewBtnText}>Avaliar {a.freelancer_name?.split(" ")[0]}</Text>
          </Pressable>
        ))}

        <View style={styles.actionBar}>
          <ActionButton icon="eye-outline" label="Ver" testID={`post-view-${g.id}`}
            onPress={() => router.push({ pathname: "/gig/[id]", params: { id: g.id } })} />
          <ActionButton icon="create-outline" label="Editar" testID={`post-edit-${g.id}`}
            onPress={() => router.push({ pathname: "/gig/edit/[id]", params: { id: g.id } })} />
          <ActionButton icon="trash-outline" label="Excluir" danger busy={busy} testID={`post-delete-${g.id}`}
            onPress={() => deleteGig(g)} />
        </View>
      </View>
    );
  };

  const renderAppPost = (a: any) => {
    const st = APP_STATUS[a.status] || APP_STATUS.applied;
    const busy = busyId === a.id;
    return (
      <View style={styles.post} testID={`post-${a.id}`}>
        <PostHeader name={a.company_name || "Empresa"} time={a.created_at} status={st} />
        <Pressable onPress={() => router.push({ pathname: "/gig/[id]", params: { id: a.gig_id } })} testID={`post-open-${a.id}`}>
          <View style={styles.postBody}>
            <Text style={styles.postTitle} numberOfLines={2}>{a.gig_title}</Text>
            {!!a.message && <Text style={styles.postDesc} numberOfLines={2}>Sua mensagem: “{a.message}”</Text>}
            <View style={styles.metaRow}>
              <Meta icon="calendar-outline" text={formatDate(a.gig_date)} />
            </View>
            {a.gig_pay != null && <Text style={styles.pay}>R$ {Number(a.gig_pay).toFixed(2).replace(".", ",")}</Text>}
          </View>
        </Pressable>
        {a.status === "history" && pendingReviews.includes(a.id) && (
          <Pressable
            testID={`review-prompt-${a.id}`}
            onPress={() => router.push({ pathname: "/review/[appId]", params: { appId: a.id, name: a.company_name, gigTitle: a.gig_title } })}
            style={styles.reviewBtn}
          >
            <Ionicons name="star" size={14} color="#fff" />
            <Text style={styles.reviewBtnText}>Avaliar empresa</Text>
          </Pressable>
        )}
        <View style={styles.actionBar}>
          <ActionButton icon="eye-outline" label="Ver vaga" testID={`post-view-${a.id}`}
            onPress={() => router.push({ pathname: "/gig/[id]", params: { id: a.gig_id } })} />
          {a.status === "approved" && (
            <ActionButton icon="chatbubbles-outline" label="Chat" testID={`chat-open-${a.id}`}
              onPress={() => router.push({ pathname: "/chat/[appId]", params: { appId: a.id, name: a.company_name } })} />
          )}
          {a.status === "approved" && (
            <ActionButton icon="checkmark-done-outline" label="Concluir" busy={busy} testID={`app-history-${a.id}`}
              onPress={() => finishShift(a)} />
          )}
        </View>
      </View>
    );
  };

  if (loading) {
    return <SafeAreaView style={styles.root}><View style={styles.center}><ActivityIndicator color={colors.brand} /></View></SafeAreaView>;
  }

  const filters = isCompany ? COMPANY_FILTERS : FREELANCER_FILTERS;

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <FlatList
        data={items}
        keyExtractor={i => i.id}
        renderItem={({ item }) => (isCompany ? renderGigPost(item) : renderAppPost(item))}
        contentContainerStyle={styles.feed}
        testID="panel-feed"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.brand} />}
        ListHeaderComponent={
          <View>
            <View style={styles.header}>
              <Text style={styles.h1}>Painel</Text>
              <Text style={styles.h1Sub}>{isCompany ? "Gerencie suas vagas publicadas" : "Acompanhe suas candidaturas"}</Text>
            </View>
            <View style={styles.statsRow}>
              {stats.map(s => (
                <View key={s.label} style={styles.stat} testID={`stat-${s.label}`}>
                  <Text style={styles.statValue}>{s.value}</Text>
                  <Text style={styles.statLabel}>{s.label}</Text>
                </View>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {filters.map(f => (
                <Pressable
                  key={f.key}
                  onPress={() => setFilter(f.key)}
                  style={[styles.chip, filter === f.key && styles.chipActive]}
                  testID={`filter-${f.key}`}
                >
                  <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>{f.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {loadError && (
              <Pressable style={styles.errorBox} onPress={load} testID="panel-error">
                <Ionicons name="alert-circle-outline" size={16} color={colors.error} />
                <Text style={styles.errorText}>{loadError}. Toque para tentar de novo.</Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty} testID="panel-empty">
            <Ionicons name={isCompany ? "megaphone-outline" : "briefcase-outline"} size={44} color={colors.borderStrong} />
            <Text style={styles.emptyTitle}>
              {filter !== "all" ? "Nada neste filtro" : isCompany ? "Você ainda não publicou vagas" : "Você ainda não se candidatou"}
            </Text>
            {isCompany && filter === "all" && (
              <Pressable style={styles.emptyCta} onPress={() => router.push("/(tabs)/new")} testID="panel-new-gig">
                <Ionicons name="add" size={18} color="#fff" />
                <Text style={styles.emptyCtaText}>Publicar vaga</Text>
              </Pressable>
            )}
          </View>
        }
      />
    </SafeAreaView>
  );
}

function PostHeader({ name, avatar, time, status }: {
  name: string; avatar?: string | null; time?: string; status: { label: string; color: string; bg: string };
}) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join("");
  return (
    <View style={styles.postHeader}>
      {avatar ? (
        <Image source={{ uri: `data:image/jpeg;base64,${avatar}` }} style={styles.avatar} contentFit="cover" />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}><Text style={styles.avatarText}>{initials || "?"}</Text></View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.postName} numberOfLines={1}>{name}</Text>
        {!!time && <Text style={styles.postTime}>{timeAgo(time)}</Text>}
      </View>
      <View style={[styles.statusPill, { backgroundColor: status.bg }]}>
        <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
      </View>
    </View>
  );
}

function Cover({ gig }: { gig: any }) {
  const src = gig.cover_base64 ? { uri: `data:image/jpeg;base64,${gig.cover_base64}` } : gig.cover_url ? { uri: gig.cover_url } : null;
  if (!src) {
    return (
      <LinearGradient colors={[colors.brand, "#1f6b5f", colors.brandPrimary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cover}>
        <Ionicons name="briefcase-outline" size={40} color="rgba(255,255,255,0.85)" />
      </LinearGradient>
    );
  }
  return <Image source={src} style={styles.cover} contentFit="cover" />;
}

function Meta({ icon, text }: { icon: any; text?: string }) {
  if (!text) return null;
  return (
    <View style={styles.meta}>
      <Ionicons name={icon} size={13} color={colors.muted} />
      <Text style={styles.metaText} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function ActionButton({ icon, label, onPress, danger, busy, testID }: {
  icon: any; label: string; onPress: () => void; danger?: boolean; busy?: boolean; testID?: string;
}) {
  const color = danger ? colors.error : colors.onSurfaceSecondary;
  return (
    <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]} testID={testID}
      accessibilityRole="button" accessibilityLabel={label}>
      {busy ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={18} color={color} />}
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

function formatDate(iso?: string) {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  // Plain dates are local calendar days; parsing them as UTC would show the previous day in Brazil.
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (isNaN(diff)) return "";
  if (diff < 60) return "agora";
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 30) return `há ${Math.floor(diff / 86400)} d`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceSecondary },
  feed: { paddingBottom: 120 },
  header: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.md, backgroundColor: colors.surface },
  h1: { fontSize: 26, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  h1Sub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  statsRow: {
    flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md,
    backgroundColor: colors.surface,
  },
  stat: {
    flex: 1, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, paddingVertical: spacing.md,
    alignItems: "center", borderWidth: 1, borderColor: colors.border,
  },
  statValue: { fontSize: 20, fontWeight: "600", color: colors.brand },
  statLabel: { fontSize: 11, color: colors.muted, marginTop: 2 },
  filters: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  chip: {
    paddingHorizontal: 14, height: 34, borderRadius: radius.pill, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface, justifyContent: "center",
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 13, color: colors.onSurfaceSecondary, fontWeight: "500" },
  chipTextActive: { color: "#fff" },
  errorBox: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.md,
    padding: spacing.md, borderRadius: radius.md, backgroundColor: "#fee2e2",
  },
  errorText: { flex: 1, fontSize: 13, color: colors.error },
  post: {
    backgroundColor: colors.surface, marginHorizontal: spacing.lg, marginBottom: spacing.lg,
    borderRadius: radius.lg, overflow: "hidden", ...shadow.soft,
  },
  postHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  postName: { fontSize: 14, fontWeight: "600", color: colors.onSurface },
  postTime: { fontSize: 12, color: colors.muted, marginTop: 1 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  statusText: { fontSize: 11, fontWeight: "600" },
  cover: { width: "100%", height: 170, backgroundColor: colors.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  postBody: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: 6 },
  postTitle: { fontSize: 17, fontWeight: "600", color: colors.onSurface, letterSpacing: -0.2 },
  postDesc: { fontSize: 13, color: colors.onSurfaceSecondary, lineHeight: 18 },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" },
  metaText: { fontSize: 12, color: colors.muted },
  pay: { fontSize: 16, fontWeight: "700", color: colors.brandPrimary, marginTop: 2 },
  engageRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingTop: spacing.md,
  },
  engageItem: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 },
  engageText: { fontSize: 13, color: colors.brand, fontWeight: "500" },
  advanceBtn: {
    flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: spacing.md,
    backgroundColor: colors.brandTertiary, borderRadius: radius.pill,
  },
  advanceText: { fontSize: 12, color: colors.brand, fontWeight: "500" },
  reviewBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    marginHorizontal: spacing.lg, marginTop: spacing.md, paddingVertical: spacing.sm,
    backgroundColor: colors.brandPrimary, borderRadius: radius.pill,
  },
  reviewBtnText: { fontSize: 13, color: "#fff", fontWeight: "500" },
  actionBar: {
    flexDirection: "row", marginTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider,
  },
  action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12 },
  actionText: { fontSize: 13, fontWeight: "500" },
  empty: { alignItems: "center", gap: spacing.md, paddingVertical: spacing["3xl"], paddingHorizontal: spacing.xl },
  emptyTitle: { fontSize: 15, color: colors.muted, textAlign: "center" },
  emptyCta: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.brand,
    paddingVertical: 12, paddingHorizontal: spacing.xl, borderRadius: radius.pill,
  },
  emptyCtaText: { color: "#fff", fontWeight: "500" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
