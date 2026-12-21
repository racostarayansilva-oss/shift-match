import { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, FlatList, Pressable, RefreshControl, ActivityIndicator, TextInput,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius, shadow } from "@/src/theme";
import { formatMoney } from "@/src/money";
import { formatDateBR as formatDate } from "@/src/dates";
import { api } from "@/src/api";
import { useAuth, needsEmailConfirmation } from "@/src/auth-context";
import { Logo } from "@/src/components/Logo";
import { JOB_ROLES } from "@/src/roles";

type Gig = {
  id: string;
  title: string;
  company_name: string;
  location: string;
  gig_date: string;
  hours: string;
  pay: number;
  tags: string[];
  cover_url?: string;
  cover_base64?: string;
  status: string;
};

const CATEGORIES = ["Todas", ...JOB_ROLES];

/** "São Luís" and "sao luis" are the same city to whoever is typing. */
function plain(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function matchCategory(gig: Gig, cat: string) {
  if (cat === "Todas") return true;
  const base = cat.toLowerCase().split(/[/(]/)[0].trim();
  const hay = `${gig.title} ${(gig.tags || []).join(" ")}`.toLowerCase();
  return hay.includes(base);
}

export default function Discover() {
  const router = useRouter();
  const { user } = useAuth();
  const [gigs, setGigs] = useState<Gig[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cat, setCat] = useState("Todas");
  const [cityQuery, setCityQuery] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api.listGigs();
      setGigs(data);
    } catch {
      // Keep what is on screen: a failed refresh is not "no gigs".
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = gigs.filter(g => {
    if (cat !== "Todas" && !matchCategory(g, cat)) return false;
    if (cityQuery.trim()) {
      if (!plain(g.location || "").includes(plain(cityQuery))) return false;
    }
    return true;
  });

  const isCompany = user?.profile_type === "company";

  const renderCard = ({ item }: { item: Gig }) => {
    const img = item.cover_base64 ? { uri: `data:image/jpeg;base64,${item.cover_base64}` } : item.cover_url ? { uri: item.cover_url } : null;
    return (
      <Pressable
        testID={`gig-card-${item.id}`}
        onPress={() => router.push({ pathname: "/gig/[id]", params: { id: item.id } })}
        style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.98 }] }]}
      >
        <View style={styles.cover}>
          {img ? (
            <>
              <Image source={img} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              <LinearGradient colors={["transparent", "rgba(10,55,64,0.55)"]} style={StyleSheet.absoluteFill} />
            </>
          ) : (
            <LinearGradient
              colors={[colors.brand, "#0e4a55", colors.brandPrimary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.placeholder}
            >
              <Ionicons name={categoryIcon(item)} size={40} color="rgba(255,255,255,0.9)" />
              <Ionicons
                name={categoryIcon(item)}
                size={110}
                color="rgba(255,255,255,0.08)"
                style={styles.placeholderGhost}
              />
            </LinearGradient>
          )}
          {isCompany && (
            <View style={[styles.statusBadge, { backgroundColor: statusColor(item.status) }]}>
              <Text style={styles.statusText}>{statusLabel(item.status)}</Text>
            </View>
          )}
        </View>
        <View style={styles.body}>
          <Text style={styles.company} numberOfLines={1}>{item.company_name}</Text>
          <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={13} color={colors.muted} />
            <Text style={styles.meta} numberOfLines={1}>{item.location}</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="time-outline" size={13} color={colors.muted} />
            <Text style={styles.meta}>{formatDate(item.gig_date)} · {item.hours}</Text>
          </View>
          <View style={styles.priceRow}>
            <Text style={styles.price}>R$ {formatMoney(item.pay)}</Text>
            <Text style={styles.priceLabel}>/turno</Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Logo size={36} />
          <View style={{ flex: 1 }} />
        </View>
        <Text style={styles.h1}>{isCompany ? "Minhas vagas" : "Descobrir turnos"}</Text>
        <Text style={styles.h1Sub}>{isCompany ? "Gerencie suas publicações" : "Vagas abertas perto de você"}</Text>

        {needsEmailConfirmation(user) && (
          <Pressable
            testID="verify-email-banner"
            onPress={() => router.push("/verify-email")}
            style={styles.verifyBanner}
          >
            <Ionicons name="mail-unread-outline" size={20} color={colors.onBrandTertiary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.verifyTitle}>Confirme seu e-mail</Text>
              <Text style={styles.verifySub}>
                {isCompany ? "Você precisa confirmar para publicar vagas." : "Você precisa confirmar para se candidatar."}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onBrandTertiary} />
          </Pressable>
        )}

        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />
          <TextInput
            testID="city-search"
            placeholder="Buscar por cidade..."
            placeholderTextColor={colors.muted}
            value={cityQuery}
            onChangeText={setCityQuery}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {cityQuery.length > 0 && (
            <Pressable onPress={() => setCityQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
      </View>

      <FlatList
        horizontal
        data={CATEGORIES}
        keyExtractor={i => i}
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 56, flexGrow: 0 }}
        contentContainerStyle={styles.chipsRow}
        renderItem={({ item }) => (
          <Pressable
            testID={`chip-${item}`}
            onPress={() => setCat(item)}
            style={[styles.chip, cat === item && styles.chipActive]}
          >
            <Text style={[styles.chipText, cat === item && styles.chipTextActive]}>{item}</Text>
          </Pressable>
        )}
      />

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} /></View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={i => i.id}
          renderItem={renderCard}
          // The empty state lives inside the list, so pulling to refresh also works when nothing is shown.
          ListEmptyComponent={
            <View style={[styles.center, { paddingTop: spacing["3xl"] }]}>
              <Ionicons name="clipboard-outline" size={48} color={colors.borderStrong} />
              <Text style={styles.emptyTitle}>
                {gigs.length > 0 ? "Nenhuma vaga com esse filtro" : isCompany ? "Nenhuma vaga ainda" : "Nada por aqui"}
              </Text>
              <Text style={styles.emptySub}>
                {gigs.length > 0
                  ? "Tente outra cidade ou categoria."
                  : isCompany ? "Toque em Nova vaga para publicar seu primeiro turno." : "Volte em breve — novas vagas todos os dias."}
              </Text>
            </View>
          }
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: 100, gap: spacing.lg, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.brand} />}
          testID="gigs-list"
        />
      )}
    </SafeAreaView>
  );
}

function categoryIcon(item: Gig): keyof typeof Ionicons.glyphMap {
  const hay = `${item.title} ${(item.tags || []).join(" ")}`.toLowerCase();
  if (hay.includes("garç") || hay.includes("garc") || hay.includes("cozinh") || hay.includes("bar")) return "restaurant-outline";
  if (hay.includes("recep")) return "clipboard-outline";
  if (hay.includes("moto") || hay.includes("entreg")) return "bicycle-outline";
  if (hay.includes("atend")) return "people-outline";
  if (hay.includes("event") || hay.includes("promo")) return "sparkles-outline";
  if (hay.includes("limp")) return "sparkles-outline";
  if (hay.includes("segur")) return "shield-outline";
  return "briefcase-outline";
}
function statusColor(s: string) {  switch (s) {
    case "open": return colors.brandPrimary;
    case "applicants": return colors.warning;
    case "confirmed": return colors.brand;
    case "completed": return colors.success;
    default: return colors.muted;
  }
}
function statusLabel(s: string) {
  return { open: "Aberta", applicants: "Candidatos", confirmed: "Confirmada", completed: "Concluída", history: "Histórico" }[s] || s;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.md },
  headerTopRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.sm },
  h1: { fontSize: 26, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  h1Sub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  verifyBanner: {
    flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md,
    backgroundColor: colors.brandTertiary, borderRadius: radius.md, padding: spacing.md,
  },
  verifyTitle: { fontSize: 14, fontWeight: "500", color: colors.onBrandTertiary },
  verifySub: { fontSize: 12, color: colors.onBrandTertiary, marginTop: 2 },
  searchBar: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    marginTop: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 10,
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.onSurface, paddingVertical: 0 },
  chipsRow: { paddingHorizontal: spacing.xl, gap: spacing.sm, alignItems: "center", paddingVertical: spacing.sm },
  chip: {
    height: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface, justifyContent: "center", flexShrink: 0,
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 13, color: colors.onSurfaceSecondary, fontWeight: "500" },
  chipTextActive: { color: "#fff" },
  card: {
    borderRadius: radius.lg, backgroundColor: colors.surface, overflow: "hidden",
    ...shadow.card,
  },
  cover: { height: 128, backgroundColor: colors.surfaceTertiary },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  placeholderGhost: { position: "absolute", right: -18, bottom: -22 },
  statusBadge: {
    position: "absolute", top: spacing.md, left: spacing.md,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill,
  },
  statusText: { color: "#fff", fontSize: 11, fontWeight: "500" },
  body: { padding: spacing.lg },
  company: { fontSize: 12, color: colors.muted, fontWeight: "500" },
  title: { fontSize: 17, color: colors.onSurface, fontWeight: "500", marginTop: 2, letterSpacing: -0.2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.xs },
  meta: { fontSize: 12, color: colors.onSurfaceSecondary },
  priceRow: { flexDirection: "row", alignItems: "baseline", marginTop: spacing.md },
  price: { fontSize: 22, color: colors.brandPrimary, fontWeight: "500", letterSpacing: -0.5 },
  priceLabel: { fontSize: 12, color: colors.muted, marginLeft: 4 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyTitle: { fontSize: 16, color: colors.onSurface, fontWeight: "500", marginTop: spacing.md },
  emptySub: { fontSize: 13, color: colors.muted, textAlign: "center" },
});
