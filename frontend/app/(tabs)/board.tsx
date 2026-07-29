import { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, Dimensions, Pressable, ActivityIndicator, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius, shadow } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";

const { width } = Dimensions.get("window");
const COL_W = width * 0.82;

const COMPANY_COLS: { key: string; title: string }[] = [
  { key: "open", title: "Aberta" },
  { key: "applicants", title: "Candidatos" },
  { key: "confirmed", title: "Confirmada" },
  { key: "completed", title: "Concluída" },
  { key: "history", title: "Histórico" },
];
const FREELANCER_COLS: { key: string; title: string }[] = [
  { key: "applied", title: "Candidatei" },
  { key: "approved", title: "Aprovado" },
  { key: "rejected", title: "Rejeitado" },
  { key: "history", title: "Histórico" },
];

const NEXT: Record<string, string | null> = {
  open: "applicants", applicants: "confirmed", confirmed: "completed", completed: "history", history: null,
};
const APP_NEXT: Record<string, string | null> = {
  applied: "approved", approved: "history", rejected: "history", history: null,
};

export default function Board() {
  const { user } = useAuth();
  const router = useRouter();
  const isCompany = user?.profile_type === "company";
  const [gigs, setGigs] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  const [pendingReviews, setPendingReviews] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      if (isCompany) {
        const res: any = await api.companyApplications();
        setGigs(res.gigs || []);
        setApps(res.applications || []);
      } else {
        const mine = await api.myApplications();
        setApps(mine);
      }
      try {
        const p: any[] = await api.pendingReviews();
        setPendingReviews(p.map(x => x.id));
      } catch {}
    } catch {}
    finally { setLoading(false); setRefreshing(false); }
  }, [isCompany]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const moveGig = async (gigId: string, status: string) => {
    try { await api.updateGigStatus(gigId, status); load(); } catch {}
  };
  const moveApp = async (appId: string, status: string) => {
    try { await api.updateAppStatus(appId, status); load(); } catch {}
  };

  const columns = isCompany ? COMPANY_COLS : FREELANCER_COLS;

  const renderColumn = ({ item: col }: { item: { key: string; title: string } }) => {
    let cards: React.ReactNode = null;
    if (isCompany) {
      const gigsInCol = gigs.filter(g => g.status === col.key);
      cards = gigsInCol.length === 0 ? (
        <Text style={styles.emptyCol}>Nenhuma vaga</Text>
      ) : gigsInCol.map(g => {
        const applicantCount = apps.filter(a => a.gig_id === g.id && a.status !== "history").length;
        return (
          <View key={g.id} style={styles.card} testID={`gig-kanban-${g.id}`}>
            <Text style={styles.cardTitle} numberOfLines={2}>{g.title}</Text>
            <View style={styles.cardMetaRow}>
              <Ionicons name="calendar-outline" size={12} color={colors.muted} />
              <Text style={styles.cardMeta}>{formatDate(g.gig_date)}</Text>
              <Text style={[styles.cardMeta, { marginLeft: "auto", color: colors.brandPrimary, fontWeight: "500" }]}>R$ {g.pay.toFixed(0)}</Text>
            </View>
            {applicantCount > 0 && (
              <View style={styles.applicantChip}>
                <Ionicons name="people" size={12} color={colors.brand} />
                <Text style={styles.applicantChipText}>{applicantCount} candidato{applicantCount > 1 ? "s" : ""}</Text>
              </View>
            )}
            {NEXT[col.key] && (
              <Pressable
                testID={`move-gig-${g.id}`}
                onPress={() => moveGig(g.id, NEXT[col.key]!)}
                style={styles.moveBtn}
              >
                <Text style={styles.moveBtnText}>Mover para {statusLabel(NEXT[col.key]!)}</Text>
                <Ionicons name="arrow-forward" size={14} color={colors.brand} />
              </Pressable>
            )}
            {col.key === "history" && apps.filter(a => a.gig_id === g.id && a.status === "history" && pendingReviews.includes(a.id)).map(a => (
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
          </View>
        );
      });
    } else {
      const appsInCol = apps.filter(a => a.status === col.key);
      cards = appsInCol.length === 0 ? (
        <Text style={styles.emptyCol}>Nada por aqui</Text>
      ) : appsInCol.map(a => (
        <View key={a.id} style={styles.card} testID={`app-kanban-${a.id}`}>
          <Text style={styles.cardCompany}>{a.company_name}</Text>
          <Text style={styles.cardTitle} numberOfLines={2}>{a.gig_title}</Text>
          <View style={styles.cardMetaRow}>
            <Ionicons name="calendar-outline" size={12} color={colors.muted} />
            <Text style={styles.cardMeta}>{formatDate(a.gig_date)}</Text>
            <Text style={[styles.cardMeta, { marginLeft: "auto", color: colors.brandPrimary, fontWeight: "500" }]}>R$ {a.gig_pay?.toFixed?.(0)}</Text>
          </View>
          {a.status === "approved" && (
            <Pressable
              testID={`chat-open-${a.id}`}
              onPress={() => router.push({ pathname: "/chat/[appId]", params: { appId: a.id, name: a.company_name } })}
              style={styles.chatBtn}
            >
              <Ionicons name="chatbubbles-outline" size={14} color={colors.brand} />
              <Text style={styles.chatBtnText}>Abrir chat</Text>
            </Pressable>
          )}
          {APP_NEXT[col.key] && col.key === "approved" && (
            <Pressable
              testID={`app-history-${a.id}`}
              onPress={() => moveApp(a.id, "history")}
              style={styles.moveBtn}
            >
              <Text style={styles.moveBtnText}>Concluir turno</Text>
              <Ionicons name="checkmark" size={14} color={colors.brand} />
            </Pressable>
          )}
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
        </View>
      ));
    }

    return (
      <View style={styles.column}>
        <View style={styles.colHeader}>
          <Text style={styles.colTitle}>{col.title}</Text>
          <View style={styles.colDot} />
        </View>
        <FlatList
          data={[0]}
          keyExtractor={() => "x"}
          renderItem={() => <View style={{ gap: spacing.md, paddingBottom: 120 }}>{cards as any}</View>}
          showsVerticalScrollIndicator={false}
        />
      </View>
    );
  };

  if (loading) {
    return <SafeAreaView style={styles.root}><View style={styles.center}><ActivityIndicator color={colors.brand} /></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.h1}>Kanban</Text>
        <Text style={styles.h1Sub}>{isCompany ? "Pipeline das suas vagas" : "Acompanhe suas candidaturas"}</Text>
      </View>
      <FlatList
        horizontal
        data={columns}
        keyExtractor={i => i.key}
        renderItem={renderColumn}
        showsHorizontalScrollIndicator={false}
        snapToInterval={COL_W + spacing.md}
        decelerationRate="fast"
        contentContainerStyle={styles.boardContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.brand} />}
        testID="kanban-board"
      />
    </SafeAreaView>
  );
}

function statusLabel(s: string) {
  return { open: "Aberta", applicants: "Candidatos", confirmed: "Confirmada", completed: "Concluída", history: "Histórico" }[s] || s;
}
function formatDate(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  } catch { return iso; }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceSecondary },
  header: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.md, backgroundColor: colors.surface },
  h1: { fontSize: 26, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  h1Sub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  boardContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  column: { width: COL_W, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, ...shadow.soft },
  colHeader: { flexDirection: "row", alignItems: "center", marginBottom: spacing.md },
  colTitle: { fontSize: 16, fontWeight: "500", color: colors.brand, letterSpacing: -0.2 },
  colDot: { width: 8, height: 8, backgroundColor: colors.brandPrimary, borderRadius: 4, marginLeft: 8 },
  card: {
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.md, gap: 4,
    borderWidth: 1, borderColor: colors.border,
  },
  cardCompany: { fontSize: 11, color: colors.muted, fontWeight: "500" },
  cardTitle: { fontSize: 14, color: colors.onSurface, fontWeight: "500" },
  cardMetaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: spacing.xs },
  cardMeta: { fontSize: 12, color: colors.muted },
  applicantChip: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: colors.brandTertiary, alignSelf: "flex-start",
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, marginTop: spacing.xs,
  },
  applicantChipText: { fontSize: 11, color: colors.brand, fontWeight: "500" },
  moveBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginTop: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.md,
    backgroundColor: colors.brandTertiary, borderRadius: radius.pill,
  },
  moveBtnText: { fontSize: 12, color: colors.brand, fontWeight: "500" },
  chatBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    marginTop: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.md,
    backgroundColor: colors.surface, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.brandTertiary,
  },
  chatBtnText: { fontSize: 12, color: colors.brand, fontWeight: "500" },
  reviewBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    marginTop: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.md,
    backgroundColor: colors.brandPrimary, borderRadius: radius.pill,
  },
  reviewBtnText: { fontSize: 12, color: "#fff", fontWeight: "500" },
  emptyCol: { fontSize: 12, color: colors.muted, fontStyle: "italic", textAlign: "center", paddingVertical: spacing.xl },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
