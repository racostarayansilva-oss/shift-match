import { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput,
} from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { formatMoney } from "@/src/money";
import { formatDateBRWeekday as formatDate } from "@/src/dates";
import { api } from "@/src/api";
import { confirmAction, notify } from "@/src/dialogs";
import { useAuth, needsEmailConfirmation } from "@/src/auth-context";

const APP_STATUS_LABEL: Record<string, string> = {
  applied: "Candidatura enviada", approved: "Aprovado", rejected: "Não selecionado", history: "Histórico",
};

export default function GigDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [gig, setGig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const insets = useSafeAreaInsets();
  const [showApply, setShowApply] = useState(false);
  const [message, setMessage] = useState("");
  const [applying, setApplying] = useState(false);
  const [applicants, setApplicants] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const g = await api.getGig(id as string);
      setGig(g);
      setLoadError(null);
      if (user?.profile_type === "company" && g.company_id === user.id) {
        try { setApplicants(await api.gigApplications(id as string)); } catch {}
      }
    } catch (e: any) {
      // Deleted gig: say so. Anything else (no signal): keep what is on screen, or offer a retry.
      if (e?.status === 404) { setGig(null); setLoadError("Vaga não encontrada. Ela pode ter sido excluída."); }
      else setLoadError("Não foi possível carregar a vaga. Confira sua conexão.");
    }
    finally { setLoading(false); }
  }, [id, user]);

  const backBar = (
    <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} testID="gig-back-fallback" style={styles.plainBack}>
      <Ionicons name="chevron-back" size={26} color={colors.brand} />
    </Pressable>
  );

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doApply = async () => {
    setApplying(true);
    try {
      await api.applyToGig(id as string, message);
      setShowApply(false);
      await load();
    } catch (e: any) {
      notify("Erro", e?.message || "Não foi possível candidatar");
    } finally { setApplying(false); }
  };

  // One decision at a time, so a double tap does not send the request twice.
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const decide = async (app: any, status: "approved" | "rejected") => {
    if (busyAppId) return;
    if (status === "rejected" && !(await confirmAction(
      "Recusar candidato", `Recusar ${app.freelancer_name || "este candidato"}? Não dá para desfazer.`, "Recusar",
    ))) return;
    setBusyAppId(app.id);
    try { await api.updateAppStatus(app.id, status); await load(); }
    catch (e: any) { notify("Erro", e?.message || "Não foi possível salvar a decisão"); }
    finally { setBusyAppId(null); }
  };

  if (loading) {
    return <SafeAreaView style={styles.root}>{backBar}<View style={styles.center}><ActivityIndicator color={colors.brand} /></View></SafeAreaView>;
  }
  if (!gig) {
    return (
      <SafeAreaView style={styles.root}>
        {backBar}
        <View style={styles.center}>
          <Text style={{ color: colors.muted, textAlign: "center", paddingHorizontal: spacing.xl }}>{loadError || "Vaga não encontrada"}</Text>
          <Pressable onPress={() => { setLoading(true); load(); }} style={{ marginTop: spacing.md, padding: spacing.sm }} testID="gig-retry">
            <Text style={{ color: colors.brand, fontWeight: "500" }}>Tentar de novo</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const cover = gig.cover_base64 ? { uri: `data:image/jpeg;base64,${gig.cover_base64}` } : gig.cover_url ? { uri: gig.cover_url } : null;
  const isOwner = user?.profile_type === "company" && gig.company_id === user.id;
  const alreadyApplied = !!gig.my_application;

  return (
    <SafeAreaView style={styles.root} edges={[]}>
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 140 + insets.bottom }} keyboardShouldPersistTaps="handled">
          <View style={styles.cover}>
            {cover ? <Image source={cover} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <View style={{ flex: 1, backgroundColor: colors.brandTertiary }} />}
            <LinearGradient colors={["rgba(10,55,64,0.4)", "transparent", "rgba(10,55,64,0.5)"]} style={StyleSheet.absoluteFill} />
            <SafeAreaView edges={["top"]} style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
              <View style={styles.headerRow}>
                <Pressable onPress={() => router.back()} testID="gig-back" style={styles.iconBtn}>
                  <Ionicons name="chevron-back" size={22} color="#fff" />
                </Pressable>
              </View>
            </SafeAreaView>
          </View>

          <View style={styles.body}>
            <Text style={styles.company}>{gig.company_name}</Text>
            <Text style={styles.title}>{gig.title}</Text>

            <View style={styles.priceCard}>
              <View>
                <Text style={styles.priceLabel}>Pagamento</Text>
                <Text style={styles.price}>R$ {formatMoney(gig.pay)}</Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.priceLabel}>Turno</Text>
                <Text style={styles.priceSide}>{gig.hours}</Text>
              </View>
            </View>

            <InfoRow icon="calendar-outline" label="Data" value={formatDate(gig.gig_date)} />
            <InfoRow icon="location-outline" label="Local" value={gig.location} />
            {gig.address ? <InfoRow icon="map-outline" label="Endereço" value={gig.address} /> : null}
            {gig.dress_code ? <InfoRow icon="shirt-outline" label="Dress code" value={gig.dress_code} /> : null}
            {gig.contact_name ? <InfoRow icon="person-outline" label="Contato" value={gig.contact_name} /> : null}

            {gig.tags?.length > 0 && (
              <View style={styles.tagsRow}>
                {gig.tags.map((t: string) => <View key={t} style={styles.tag}><Text style={styles.tagText}>{t}</Text></View>)}
              </View>
            )}

            <Section title="Sobre o turno">{gig.description}</Section>

            {gig.requirements?.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Requisitos</Text>
                {gig.requirements.map((r: string, i: number) => (
                  <View key={i} style={styles.bulletRow}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.brandPrimary} />
                    <Text style={styles.bulletText}>{r}</Text>
                  </View>
                ))}
              </View>
            )}
            {gig.benefits?.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Benefícios</Text>
                {gig.benefits.map((r: string, i: number) => (
                  <View key={i} style={styles.bulletRow}>
                    <Ionicons name="gift-outline" size={16} color={colors.brand} />
                    <Text style={styles.bulletText}>{r}</Text>
                  </View>
                ))}
              </View>
            )}

            {isOwner && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Candidatos ({applicants.length})</Text>
                {applicants.length === 0 && <Text style={styles.emptyText}>Aguardando candidatos.</Text>}
                {applicants.map(a => (
                  <View key={a.id} style={styles.appCard} testID={`applicant-${a.id}`}>
                    <Pressable
                      onPress={() => router.push({ pathname: "/profile/[id]", params: { id: a.freelancer_id } })}
                      style={styles.appAvatar}
                    >
                      {a.freelancer_avatar ? (
                        <Image source={{ uri: `data:image/jpeg;base64,${a.freelancer_avatar}` }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                      ) : (
                        <Text style={styles.appAvatarText}>{(a.freelancer_name || "?").slice(0, 2).toUpperCase()}</Text>
                      )}
                    </Pressable>
                    <Pressable
                      onPress={() => router.push({ pathname: "/profile/[id]", params: { id: a.freelancer_id } })}
                      style={{ flex: 1 }}
                    >
                      <Text style={styles.appName}>{a.freelancer_name}</Text>
                      <View style={styles.appStatusPill}>
                        <Text style={styles.appStatusText}>{APP_STATUS_LABEL[a.status] ?? a.status}</Text>
                      </View>
                      {!!a.message && <Text style={styles.appMsg}>{`"${a.message}"`}</Text>}
                    </Pressable>
                    {a.status === "applied" && (
                      <View style={{ gap: 6, opacity: busyAppId === a.id ? 0.5 : 1 }}>
                        <Pressable onPress={() => decide(a, "approved")} disabled={!!busyAppId} style={styles.approveBtn} testID={`approve-${a.id}`}>
                          <Ionicons name="checkmark" size={16} color="#fff" />
                        </Pressable>
                        <Pressable onPress={() => decide(a, "rejected")} disabled={!!busyAppId} style={styles.rejectBtn} testID={`reject-${a.id}`}>
                          <Ionicons name="close" size={16} color={colors.error} />
                        </Pressable>
                      </View>
                    )}
                    {(a.status === "approved" || a.status === "history") && (
                      <View style={{ gap: 6, alignItems: "center" }}>
                        <Pressable
                          onPress={() => router.push({ pathname: "/chat/[appId]", params: { appId: a.id, name: a.freelancer_name } })}
                          style={styles.approveBtn}
                          testID={`chat-with-${a.id}`}
                        >
                          <Ionicons name="chatbubbles" size={16} color="#fff" />
                        </Pressable>
                        {a.payment_status === "paid" ? (
                          <View style={styles.paidPill}>
                            <Ionicons name="checkmark-circle" size={13} color={colors.success} />
                            <Text style={styles.paidPillText}>Pago</Text>
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => router.push({ pathname: "/pay/[appId]", params: { appId: a.id, name: a.freelancer_name } })}
                            style={styles.payBtn}
                            testID={`pay-${a.id}`}
                          >
                            <Ionicons name="card" size={13} color="#fff" />
                            <Text style={styles.payBtnText}>Pagar</Text>
                          </Pressable>
                        )}
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Sticky bottom CTA */}
        {!isOwner && user?.profile_type === "freelancer" && (
          // Rides on top of the keyboard: an absolutely positioned bar is not moved by padding.
          <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }} style={[styles.stickyBottom, { paddingBottom: spacing.lg + insets.bottom }]}>
            {alreadyApplied ? (
              gig.my_application?.status === "approved" || gig.my_application?.status === "history" ? (
                <Pressable
                  testID="chat-cta"
                  onPress={() => router.push({ pathname: "/chat/[appId]", params: { appId: gig.my_application.id, name: gig.company_name } })}
                  style={styles.applyBtn}
                >
                  <Ionicons name="chatbubbles-outline" size={18} color="#fff" />
                  <Text style={styles.applyText}>Abrir chat</Text>
                </Pressable>
              ) : (
                <View style={[styles.applyBtn, { backgroundColor: colors.surfaceTertiary }]}>
                  <Ionicons name="checkmark-circle" size={18} color={colors.brand} />
                  <Text style={[styles.applyText, { color: colors.brand }]}>Você já se candidatou</Text>
                </View>
              )
            ) : showApply ? (
              <View>
                <TextInput
                  testID="apply-message"
                  placeholder="Mensagem (opcional)"
                  placeholderTextColor={colors.muted}
                  value={message}
                  onChangeText={setMessage}
                  style={styles.msgInput}
                  multiline
                />
                <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
                  <Pressable onPress={() => setShowApply(false)} style={[styles.applyBtn, { flex: 1, backgroundColor: colors.surfaceSecondary }]}>
                    <Text style={[styles.applyText, { color: colors.brand }]}>Cancelar</Text>
                  </Pressable>
                  <Pressable testID="apply-confirm" onPress={doApply} disabled={applying} style={[styles.applyBtn, { flex: 2 }]}>
                    {applying ? <ActivityIndicator color="#fff" /> : <Text style={styles.applyText}>Enviar</Text>}
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                testID="apply-btn"
                onPress={() => (needsEmailConfirmation(user)
                  ? router.push({ pathname: "/verify-email", params: { reason: "apply" } })
                  : setShowApply(true))}
                style={styles.applyBtn}
              >
                <Text style={styles.applyText}>Candidatar-se</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </Pressable>
            )}
          </KeyboardStickyView>
        )}
      </View>
    </SafeAreaView>
  );
}

function Section({ title, children }: any) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionBody}>{children}</Text>
    </View>
  );
}
function InfoRow({ icon, label, value }: any) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={16} color={colors.brand} />
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  plainBack: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignSelf: "flex-start" },
  cover: { height: 260, backgroundColor: colors.surfaceTertiary },
  headerRow: { flexDirection: "row", paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" },
  body: {
    marginTop: -20, backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    padding: spacing.xl, paddingTop: spacing.xl,
  },
  company: { fontSize: 13, color: colors.muted, fontWeight: "500" },
  title: { fontSize: 24, color: colors.brand, fontWeight: "500", marginTop: 4, letterSpacing: -0.3 },
  priceCard: {
    marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.lg,
    backgroundColor: colors.brandTertiary,
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
  },
  priceLabel: { fontSize: 11, color: colors.brand, fontWeight: "500", textTransform: "uppercase", letterSpacing: 0.5 },
  price: { fontSize: 30, color: colors.brandPrimary, fontWeight: "500", letterSpacing: -0.5 },
  priceSide: { fontSize: 15, color: colors.brand, fontWeight: "500", marginTop: 2 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  infoLabel: { fontSize: 12, color: colors.muted, minWidth: 80 },
  infoValue: { fontSize: 14, color: colors.onSurface, flex: 1, textAlign: "right" },
  tagsRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.md },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceSecondary },
  tagText: { fontSize: 11, color: colors.onSurfaceSecondary, fontWeight: "500" },
  section: { marginTop: spacing.xl },
  sectionTitle: { fontSize: 15, color: colors.brand, fontWeight: "500", marginBottom: spacing.sm },
  sectionBody: { fontSize: 14, color: colors.onSurfaceSecondary, lineHeight: 21 },
  bulletRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start", marginBottom: spacing.xs },
  bulletText: { flex: 1, fontSize: 14, color: colors.onSurfaceSecondary, lineHeight: 20 },
  emptyText: { fontSize: 13, color: colors.muted, fontStyle: "italic" },
  appCard: {
    flexDirection: "row", gap: spacing.md, padding: spacing.md, alignItems: "center",
    borderRadius: radius.md, backgroundColor: colors.surfaceSecondary, marginBottom: spacing.sm,
  },
  appAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  appAvatarText: { color: "#fff", fontSize: 14, fontWeight: "500" },
  appName: { fontSize: 14, color: colors.onSurface, fontWeight: "500" },
  appStatusPill: { backgroundColor: colors.brandTertiary, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, marginTop: 2 },
  appStatusText: { fontSize: 10, color: colors.brand, fontWeight: "500" },
  appMsg: { fontSize: 12, color: colors.muted, marginTop: 4, fontStyle: "italic" },
  approveBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  payBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: colors.brand, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill,
  },
  payBtnText: { color: "#fff", fontSize: 11, fontWeight: "500" },
  paidPill: {
    flexDirection: "row", alignItems: "center", gap: 3,
    backgroundColor: colors.surfaceSecondary, paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.pill,
  },
  paidPillText: { color: colors.success, fontSize: 11, fontWeight: "500" },
  rejectBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.error, alignItems: "center", justifyContent: "center" },
  stickyBottom: {
    position: "absolute", left: 0, right: 0, bottom: 0,
    paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.lg,
    backgroundColor: "rgba(255,255,255,0.98)", borderTopWidth: 1, borderTopColor: colors.divider,
  },
  applyBtn: {
    backgroundColor: colors.brand, paddingVertical: 16, borderRadius: radius.pill,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm,
  },
  applyText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  msgInput: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: 10, backgroundColor: colors.surfaceSecondary,
    minHeight: 60, textAlignVertical: "top", color: colors.onSurface, fontSize: 14,
  },
});
