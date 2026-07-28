import { useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TextInput, Pressable, KeyboardAvoidingView, Platform,
  ActivityIndicator, Keyboard, TouchableWithoutFeedback,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth-context";

const COVER_OPTIONS = [
  "https://images.unsplash.com/photo-1566670735914-b2038696981d?w=800&q=80",
  "https://images.unsplash.com/photo-1627931539006-d5c4677e05ea?w=800&q=80",
  "https://images.unsplash.com/photo-1587476351660-e9fa4bb8b26c?w=800&q=80",
  "https://images.unsplash.com/photo-1521737604893-d14cc237f11d?w=800&q=80",
  "https://images.unsplash.com/photo-1475721027785-f74eccf877e2?w=800&q=80",
];

const TAG_SUGGESTIONS = ["Garçom", "Recepcionista", "Motoboy", "Atendente", "Evento", "Fim de semana", "Inglês"];

export default function NewGig() {
  const router = useRouter();
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [address, setAddress] = useState("");
  const [gigDate, setGigDate] = useState("");
  const [hours, setHours] = useState("");
  const [pay, setPay] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [cover, setCover] = useState<string>(COVER_OPTIONS[0]);
  const [requirements, setRequirements] = useState("");
  const [benefits, setBenefits] = useState("");
  const [dress, setDress] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user?.profile_type !== "company") {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.centered}>
          <Ionicons name="lock-closed-outline" size={48} color={colors.borderStrong} />
          <Text style={styles.lockTitle}>Área da empresa</Text>
          <Text style={styles.lockSub}>Apenas contas de empresa podem publicar vagas.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const toggleTag = (t: string) => {
    setTags(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  };

  const submit = async () => {
    setError(null);
    if (!title || !description || !location || !gigDate || !hours || !pay) {
      setError("Preencha os campos obrigatórios."); return;
    }
    const payNum = parseFloat(pay.replace(",", "."));
    if (isNaN(payNum) || payNum <= 0) { setError("Valor inválido."); return; }
    setSaving(true);
    try {
      await api.createGig({
        title, description, location, address, gig_date: gigDate, hours,
        pay: payNum,
        tags,
        cover_url: cover,
        requirements: requirements.split("\n").map(s => s.trim()).filter(Boolean),
        benefits: benefits.split("\n").map(s => s.trim()).filter(Boolean),
        dress_code: dress,
      });
      // reset
      setTitle(""); setDescription(""); setLocation(""); setAddress(""); setGigDate(""); setHours("");
      setPay(""); setTags([]); setRequirements(""); setBenefits(""); setDress("");
      router.replace("/(tabs)/discover");
    } catch (e: any) {
      setError(e?.message || "Erro ao criar vaga");
    } finally { setSaving(false); }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Text style={styles.h1}>Nova vaga</Text>
            <Text style={styles.h1Sub}>Publique um turno em minutos</Text>

            <Text style={styles.label}>Capa</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {COVER_OPTIONS.map((c, i) => (
                <Pressable key={i} onPress={() => setCover(c)} testID={`cover-${i}`}>
                  <View style={[styles.coverThumb, cover === c && styles.coverThumbActive]}>
                    <View style={{ ...StyleSheet.absoluteFillObject, backgroundColor: colors.surfaceTertiary, borderRadius: radius.md }} />
                    {/* using expo-image via require would need import; keep bg tint + Ionicons */}
                    <Ionicons name="image-outline" size={20} color={colors.brand} />
                  </View>
                </Pressable>
              ))}
            </ScrollView>

            <Field label="Título*" value={title} onChangeText={setTitle} placeholder="Ex.: Garçom(nete) para brunch" testID="new-title" />
            <Field label="Descrição*" value={description} onChangeText={setDescription} placeholder="Fale sobre o turno..." testID="new-desc" multiline />
            <Field label="Bairro/Cidade*" value={location} onChangeText={setLocation} placeholder="Ex.: Vila Madalena, São Paulo" testID="new-location" />
            <Field label="Endereço" value={address} onChangeText={setAddress} placeholder="Rua e número" testID="new-address" />
            <Field label="Data* (AAAA-MM-DD)" value={gigDate} onChangeText={setGigDate} placeholder="2026-06-15" testID="new-date" />
            <Field label="Horário*" value={hours} onChangeText={setHours} placeholder="09:00 - 15:00" testID="new-hours" />
            <Field label="Pagamento (R$)*" value={pay} onChangeText={setPay} placeholder="220" keyboardType="numeric" testID="new-pay" />

            <Text style={styles.label}>Tags</Text>
            <View style={styles.tagsWrap}>
              {TAG_SUGGESTIONS.map(t => (
                <Pressable key={t} onPress={() => toggleTag(t)} testID={`tag-${t}`}
                  style={[styles.tag, tags.includes(t) && styles.tagActive]}>
                  <Text style={[styles.tagText, tags.includes(t) && styles.tagTextActive]}>{t}</Text>
                </Pressable>
              ))}
            </View>

            <Field label="Requisitos (um por linha)" value={requirements} onChangeText={setRequirements}
              placeholder="Experiência mínima 6 meses\nBoa apresentação" testID="new-reqs" multiline />
            <Field label="Benefícios (um por linha)" value={benefits} onChangeText={setBenefits}
              placeholder="Refeição inclusa\nPagamento no dia" testID="new-benefits" multiline />
            <Field label="Dress code" value={dress} onChangeText={setDress} placeholder="Calça preta e camisa branca" testID="new-dress" />

            {error && <Text style={styles.error}>{error}</Text>}

            <Pressable
              testID="new-submit"
              disabled={saving}
              onPress={submit}
              style={({ pressed }) => [styles.cta, (pressed || saving) && { opacity: 0.85 }]}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Publicar vaga</Text>}
            </Pressable>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field(props: any) {
  return (
    <>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        {...props}
        style={[styles.input, props.multiline && { minHeight: 90, textAlignVertical: "top" }]}
        placeholderTextColor={colors.muted}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.xl, paddingBottom: 120 },
  h1: { fontSize: 26, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  h1Sub: { fontSize: 13, color: colors.muted, marginTop: 2, marginBottom: spacing.lg },
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginBottom: spacing.xs, marginTop: spacing.md, fontWeight: "500" },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: 12, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
  },
  coverThumb: {
    width: 90, height: 60, borderRadius: radius.md, borderWidth: 2, borderColor: "transparent",
    alignItems: "center", justifyContent: "center",
  },
  coverThumbActive: { borderColor: colors.brandPrimary },
  tagsWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.xs },
  tag: {
    paddingHorizontal: 12, height: 32, borderRadius: radius.pill, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surfaceSecondary, justifyContent: "center",
  },
  tagActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  tagText: { fontSize: 12, color: colors.onSurfaceSecondary, fontWeight: "500" },
  tagTextActive: { color: "#fff" },
  error: { color: colors.error, marginTop: spacing.md, fontSize: 13 },
  cta: {
    marginTop: spacing.xl, backgroundColor: colors.brand, paddingVertical: 16,
    borderRadius: radius.pill, alignItems: "center",
  },
  ctaText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.xl },
  lockTitle: { fontSize: 18, color: colors.onSurface, fontWeight: "500", marginTop: spacing.md },
  lockSub: { fontSize: 13, color: colors.muted, textAlign: "center" },
});
