import { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { useAuth } from "@/src/auth-context";
import { api } from "@/src/api";
import { Logo } from "@/src/components/Logo";

export default function Profile() {
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [category, setCategory] = useState(user?.category || "");
  const [city, setCity] = useState(user?.city || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [rating, setRating] = useState<{ average: number; count: number }>({ average: 0, count: 0 });

  useEffect(() => {
    api.myReviewSummary().then(setRating).catch(() => {});
  }, []);

  if (!user) return null;

  const save = async () => {
    setSaving(true);
    try {
      await api.updateProfile({ full_name: fullName, category, city, phone, bio });
      await refreshUser();
      setEditing(false);
    } catch (e: any) {
      Alert.alert("Erro", e?.message || "Não foi possível salvar");
    } finally { setSaving(false); }
  };

  const initials = (user.full_name || user.email).slice(0, 2).toUpperCase();

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={styles.hero}>
          <Logo size={40} style={{ position: "absolute", top: 16, right: 16, opacity: 0.55 }} />
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.name} testID="profile-name">{user.full_name}</Text>
          <View style={styles.typePill}>
            <Ionicons
              name={user.profile_type === "company" ? "business" : "person"}
              size={12}
              color={colors.brand}
            />
            <Text style={styles.typePillText}>
              {user.profile_type === "company" ? "Empresa" : "Freelancer"}
            </Text>
          </View>
          <Text style={styles.email}>{user.email}</Text>

          <View style={styles.ratingBox} testID="profile-rating">
            <Ionicons name="star" size={16} color={colors.brandPrimary} />
            <Text style={styles.ratingText}>
              {rating.count === 0 ? "Sem avaliações ainda" : `${rating.average.toFixed(1)} · ${rating.count} avaliaç${rating.count === 1 ? "ão" : "ões"}`}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Detalhes</Text>
            {!editing ? (
              <Pressable onPress={() => setEditing(true)} testID="edit-profile">
                <Text style={styles.editBtn}>Editar</Text>
              </Pressable>
            ) : (
              <Pressable onPress={save} disabled={saving} testID="save-profile">
                {saving ? <ActivityIndicator color={colors.brand} /> : <Text style={styles.editBtn}>Salvar</Text>}
              </Pressable>
            )}
          </View>

          {editing ? (
            <>
              <FieldEdit label="Nome" value={fullName} onChangeText={setFullName} />
              <FieldEdit label={user.profile_type === "company" ? "Segmento" : "Categoria"} value={category} onChangeText={setCategory} placeholder="Ex.: Garçom, Cafeteria" />
              <FieldEdit label="Cidade" value={city} onChangeText={setCity} placeholder="Ex.: São Paulo" />
              <FieldEdit label="Telefone" value={phone} onChangeText={setPhone} placeholder="+55 11 ..." keyboardType="phone-pad" />
              <FieldEdit label="Bio" value={bio} onChangeText={setBio} multiline placeholder="Conte um pouco sobre você" />
            </>
          ) : (
            <>
              <Row icon="briefcase-outline" label={user.profile_type === "company" ? "Segmento" : "Categoria"} value={user.category || "—"} />
              <Row icon="location-outline" label="Cidade" value={user.city || "—"} />
              <Row icon="call-outline" label="Telefone" value={user.phone || "—"} />
              <Row icon="chatbubble-ellipses-outline" label="Bio" value={user.bio || "—"} multiline />
            </>
          )}
        </View>

        <Pressable
          testID="logout-btn"
          onPress={async () => { await logout(); router.replace("/landing"); }}
          style={styles.logout}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.error} />
          <Text style={styles.logoutText}>Sair</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ icon, label, value, multiline }: any) {
  return (
    <View style={[styles.row, multiline && { alignItems: "flex-start" }]}>
      <Ionicons name={icon} size={18} color={colors.brand} style={{ marginTop: multiline ? 2 : 0 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
    </View>
  );
}

function FieldEdit(props: any) {
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={styles.rowLabel}>{props.label}</Text>
      <TextInput
        {...props}
        style={[styles.input, props.multiline && { minHeight: 80, textAlignVertical: "top" }]}
        placeholderTextColor={colors.muted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  hero: {
    backgroundColor: colors.surfaceTertiary,
    alignItems: "center",
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  avatar: {
    width: 88, height: 88, borderRadius: 44, backgroundColor: colors.brand,
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { color: "#fff", fontSize: 30, fontWeight: "500", letterSpacing: -0.5 },
  name: { fontSize: 22, fontWeight: "500", color: colors.brand, marginTop: spacing.md, letterSpacing: -0.3 },
  typePill: {
    flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.brandTertiary,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, marginTop: 6,
  },
  typePillText: { fontSize: 12, color: colors.brand, fontWeight: "500" },
  email: { fontSize: 13, color: colors.muted, marginTop: 4 },
  ratingBox: {
    flexDirection: "row", alignItems: "center", gap: 6,
    marginTop: spacing.md, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: colors.surface, borderRadius: radius.pill,
  },
  ratingText: { fontSize: 13, color: colors.brand, fontWeight: "500" },
  section: { padding: spacing.xl },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "500", color: colors.brand },
  editBtn: { color: colors.brandPrimary, fontWeight: "500" },
  row: {
    flexDirection: "row", gap: spacing.md, alignItems: "center",
    paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  rowLabel: { fontSize: 12, color: colors.muted },
  rowValue: { fontSize: 15, color: colors.onSurface, marginTop: 2 },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: 10, marginTop: 6,
    backgroundColor: colors.surfaceSecondary, color: colors.onSurface, fontSize: 15,
  },
  logout: {
    marginTop: spacing.md, marginHorizontal: spacing.xl, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: spacing.sm,
    paddingVertical: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.error,
  },
  logoutText: { color: colors.error, fontWeight: "500" },
});
