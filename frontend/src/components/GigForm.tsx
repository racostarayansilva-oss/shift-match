import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { brToIso, formatDateBR, maskDateInput, todayIso } from "@/src/dates";
import { pickImageBase64 } from "@/src/images";
import { formatMoney, parsePay } from "@/src/money";
import { maskHours, maskMoney, onlyDigits } from "@/src/masks";

export const COVER_OPTIONS = [
  "https://images.unsplash.com/photo-1566670735914-b2038696981d?w=800&q=80",
  "https://images.unsplash.com/photo-1627931539006-d5c4677e05ea?w=800&q=80",
  "https://images.unsplash.com/photo-1587476351660-e9fa4bb8b26c?w=800&q=80",
  "https://images.unsplash.com/photo-1521737604893-d14cc237f11d?w=800&q=80",
  "https://images.unsplash.com/photo-1475721027785-f74eccf877e2?w=800&q=80",
];

const TAG_SUGGESTIONS = ["Garçom", "Recepcionista", "Motoboy", "Atendente", "Evento", "Fim de semana", "Inglês"];

export type GigPayload = {
  title: string; description: string; location: string; address: string; gig_date: string; hours: string;
  pay: number; tags: string[]; cover_url: string; cover_base64: string | null; requirements: string[]; benefits: string[]; dress_code: string;
};

type Props = {
  initial?: Partial<GigPayload> & { cover_base64?: string | null };
  submitLabel: string;
  onSubmit: (payload: GigPayload) => Promise<void>;
  testIDPrefix?: string;
};

function validHours(text: string): boolean {
  const d = onlyDigits(text);
  if (d.length !== 8) return false;
  const [h1, m1, h2, m2] = [d.slice(0, 2), d.slice(2, 4), d.slice(4, 6), d.slice(6, 8)].map(Number);
  return h1 <= 23 && h2 <= 23 && m1 <= 59 && m2 <= 59;
}

/** Shared by "Nova vaga" and "Editar vaga"; validates and builds the API payload. */
export function GigForm({ initial, submitLabel, onSubmit, testIDPrefix = "new" }: Props) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [gigDate, setGigDate] = useState(initial?.gig_date ? formatDateBR(initial.gig_date) : "");
  const [hours, setHours] = useState(initial?.hours ?? "");
  const [pay, setPay] = useState(initial?.pay != null ? formatMoney(initial.pay) : "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  // A photo from the gallery wins over the stock covers; choosing a stock cover drops it.
  const [coverBase64, setCoverBase64] = useState<string | null>(initial?.cover_base64 || null);
  // A gig edited without any cover keeps none instead of silently getting the first stock photo.
  const [cover, setCover] = useState<string>(initial ? (initial.cover_url ?? "") : COVER_OPTIONS[0]);
  const [requirements, setRequirements] = useState((initial?.requirements ?? []).join("\n"));
  const [benefits, setBenefits] = useState((initial?.benefits ?? []).join("\n"));
  const [dress, setDress] = useState(initial?.dress_code ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleTag = (t: string) => {
    setTags(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  };

  const pickCover = async () => {
    const b64 = await pickImageBase64("library", { aspect: [16, 9], maxWidth: 1280 });
    if (b64) setCoverBase64(b64);
  };

  const submit = async () => {
    setError(null);
    if (!title.trim() || !description.trim() || !location.trim() || !gigDate.trim() || !hours.trim() || !pay.trim()) {
      setError("Preencha os campos obrigatórios."); return;
    }
    // Hours are typed as 09:00 - 15:00; an old gig being edited may keep the text it had.
    if (hours !== initial?.hours && !validHours(hours)) {
      setError("Horário inválido. Use o formato 09:00 - 15:00."); return;
    }
    const isoDate = brToIso(gigDate);
    if (!isoDate) { setError("Data inválida. Use o formato DD/MM/AAAA."); return; }
    // A past day would hide the gig from freelancers (an old gig being edited may keep its date).
    if (isoDate < todayIso() && isoDate !== initial?.gig_date) { setError("A data da vaga já passou."); return; }
    const payNum = parsePay(pay);
    if (isNaN(payNum) || payNum <= 0) { setError("Valor inválido."); return; }
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(), description: description.trim(), location: location.trim(), address: address.trim(),
        gig_date: isoDate, hours: hours.trim(), pay: payNum, tags, cover_url: cover || "", cover_base64: coverBase64,
        requirements: requirements.split("\n").map(s => s.trim()).filter(Boolean),
        benefits: benefits.split("\n").map(s => s.trim()).filter(Boolean),
        dress_code: dress.trim(),
      });
    } catch (e: any) {
      setError(e?.message || "Não foi possível salvar a vaga");
    } finally { setSaving(false); }
  };

  const id = (s: string) => `${testIDPrefix}-${s}`;

  return (
    <View>
      <Text style={styles.label}>Capa</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        <Pressable onPress={pickCover} testID="cover-gallery" accessibilityLabel="Escolher foto da galeria">
          <View style={[styles.coverThumb, styles.galleryThumb, coverBase64 != null && styles.coverThumbActive]}>
            {coverBase64 ? (
              <Image source={{ uri: `data:image/jpeg;base64,${coverBase64}` }} style={styles.coverImg} contentFit="cover" />
            ) : (
              <>
                <Ionicons name="images-outline" size={20} color={colors.brand} />
                <Text style={styles.galleryText}>Galeria</Text>
              </>
            )}
          </View>
        </Pressable>
        {COVER_OPTIONS.map((c, i) => (
          <Pressable key={c} onPress={() => { setCover(c); setCoverBase64(null); }} testID={`cover-${i}`}>
            <View style={[styles.coverThumb, coverBase64 == null && cover === c && styles.coverThumbActive]}>
              <Image source={{ uri: c }} style={styles.coverImg} contentFit="cover" />
            </View>
          </Pressable>
        ))}
      </ScrollView>

      <Field label="Título*" value={title} onChangeText={setTitle} placeholder="Ex.: Garçom(nete) para brunch" testID={id("title")} />
      <Field label="Descrição*" value={description} onChangeText={setDescription} placeholder="Fale sobre o turno..." testID={id("desc")} multiline />
      <Field label="Bairro/Cidade*" value={location} onChangeText={setLocation} placeholder="Ex.: Vila Madalena, São Paulo" testID={id("location")} />
      <Field label="Endereço" value={address} onChangeText={setAddress} placeholder="Rua e número" testID={id("address")} />
      <Field label="Data* (DD/MM/AAAA)" value={gigDate} onChangeText={(t: string) => setGigDate(maskDateInput(t))}
        placeholder="15/06/2026" keyboardType="number-pad" maxLength={10} testID={id("date")} />
      <Field label="Horário*" value={hours} onChangeText={(t: string) => setHours(maskHours(t))}
        placeholder="09:00 - 15:00" keyboardType="number-pad" maxLength={13} testID={id("hours")} />
      <Field label="Pagamento (R$)*" value={pay} onChangeText={(t: string) => setPay(prev => maskMoney(t, prev))}
        placeholder="220,00" keyboardType="decimal-pad" testID={id("pay")} />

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
        placeholder={"Experiência mínima 6 meses\nBoa apresentação"} testID={id("reqs")} multiline />
      <Field label="Benefícios (um por linha)" value={benefits} onChangeText={setBenefits}
        placeholder={"Refeição inclusa\nPagamento no dia"} testID={id("benefits")} multiline />
      <Field label="Dress code" value={dress} onChangeText={setDress} placeholder="Calça preta e camisa branca" testID={id("dress")} />

      {error && <Text style={styles.error} testID={id("error")}>{error}</Text>}

      <Pressable
        testID={id("submit")}
        disabled={saving}
        onPress={submit}
        style={({ pressed }) => [styles.cta, (pressed || saving) && { opacity: 0.85 }]}
      >
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>{submitLabel}</Text>}
      </Pressable>
    </View>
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
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginBottom: spacing.xs, marginTop: spacing.md, fontWeight: "500" },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: 12, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
  },
  coverThumb: {
    width: 90, height: 60, borderRadius: radius.md, borderWidth: 2, borderColor: "transparent", overflow: "hidden",
  },
  coverThumbActive: { borderColor: colors.brandPrimary },
  galleryThumb: {
    alignItems: "center", justifyContent: "center", gap: 2,
    borderColor: colors.border, borderStyle: "dashed", backgroundColor: colors.surfaceSecondary,
  },
  galleryText: { fontSize: 11, color: colors.brand, fontWeight: "500" },
  coverImg: { width: "100%", height: "100%", backgroundColor: colors.surfaceTertiary },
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
});
