import { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Alert, Linking } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { colors, spacing, radius } from "@/src/theme";
import { useAuth } from "@/src/auth-context";
import { api } from "@/src/api";
import { Logo } from "@/src/components/Logo";
import { SelectField, SelectModal } from "@/src/components/SelectModal";
import { CARGO_OPTIONS, EXPERIENCE_LEVELS } from "@/src/roles";

export default function Profile() {
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [category, setCategory] = useState(user?.category || "");
  const [experience, setExperience] = useState(user?.experience_years || "");
  const [city, setCity] = useState(user?.city || "");
  const [state, setState] = useState(user?.state || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [avatarBase64, setAvatarBase64] = useState<string | null>(user?.avatar_base64 || null);
  const [rating, setRating] = useState<{ average: number; count: number }>({ average: 0, count: 0 });
  const [showCargo, setShowCargo] = useState(false);
  const [showExp, setShowExp] = useState(false);

  useEffect(() => {
    api.myReviewSummary().then(setRating).catch(() => {});
  }, []);

  if (!user) return null;

  const isFreelancer = user.profile_type === "freelancer";

  const applyImage = (res: ImagePicker.ImagePickerResult) => {
    if (!res.canceled && res.assets?.[0]?.base64) setAvatarBase64(res.assets[0].base64);
  };
  const handleDenied = (perm: ImagePicker.PermissionResponse, label: string) => {
    if (!perm.canAskAgain) {
      Alert.alert("Permissão necessária", `Ative o acesso à ${label} nas configurações do celular.`, [
        { text: "Cancelar", style: "cancel" },
        { text: "Abrir configurações", onPress: () => Linking.openSettings() },
      ]);
    }
  };
  const pickImage = async (from: "camera" | "library") => {
    try {
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true,
      };
      if (from === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return handleDenied(perm, "câmera");
        applyImage(await ImagePicker.launchCameraAsync(opts));
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return handleDenied(perm, "galeria");
        applyImage(await ImagePicker.launchImageLibraryAsync(opts));
      }
    } catch {
      Alert.alert("Erro", "Não foi possível abrir a imagem.");
    }
  };
  const chooseImage = () => {
    Alert.alert("Foto de perfil", "Escolha a origem da imagem", [
      { text: "Tirar foto", onPress: () => pickImage("camera") },
      { text: "Escolher da galeria", onPress: () => pickImage("library") },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.updateProfile({
        full_name: fullName, category, experience_years: experience,
        city, state, phone, bio, avatar_base64: avatarBase64,
      });
      await refreshUser();
      setEditing(false);
    } catch (e: any) {
      Alert.alert("Erro", e?.message || "Não foi possível salvar");
    } finally { setSaving(false); }
  };

  const cancelEdit = () => {
    setFullName(user.full_name || "");
    setCategory(user.category || "");
    setExperience(user.experience_years || "");
    setCity(user.city || "");
    setState(user.state || "");
    setPhone(user.phone || "");
    setBio(user.bio || "");
    setAvatarBase64(user.avatar_base64 || null);
    setEditing(false);
  };

  const initials = (user.full_name || user.email).slice(0, 2).toUpperCase();
  const avatarUri = avatarBase64 ? `data:image/jpeg;base64,${avatarBase64}` : null;

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={styles.hero}>
          <Logo size={40} style={{ position: "absolute", top: 16, right: 16, opacity: 0.55 }} />
          <Pressable
            onPress={editing ? chooseImage : undefined}
            style={styles.avatar}
            testID="profile-avatar"
          >
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} contentFit="cover" />
            ) : (
              <Text style={styles.avatarText}>{initials}</Text>
            )}
            {editing && (
              <View style={styles.cameraBadge} testID="change-photo">
                <Ionicons name="camera" size={16} color="#fff" />
              </View>
            )}
          </Pressable>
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
              <View style={{ flexDirection: "row", gap: spacing.lg }}>
                <Pressable onPress={cancelEdit} testID="cancel-profile">
                  <Text style={[styles.editBtn, { color: colors.muted }]}>Cancelar</Text>
                </Pressable>
                <Pressable onPress={save} disabled={saving} testID="save-profile">
                  {saving ? <ActivityIndicator color={colors.brand} /> : <Text style={styles.editBtn}>Salvar</Text>}
                </Pressable>
              </View>
            )}
          </View>

          {editing ? (
            <>
              <FieldEdit label="Nome" value={fullName} onChangeText={setFullName} />
              {isFreelancer ? (
                <>
                  <SelectField
                    label="Cargo/Função"
                    value={category}
                    placeholder="Selecione seu cargo"
                    onPress={() => setShowCargo(true)}
                    testID="select-cargo"
                  />
                  <SelectField
                    label="Nível de experiência"
                    value={experience}
                    placeholder="Selecione seu tempo de experiência"
                    onPress={() => setShowExp(true)}
                    testID="select-exp"
                  />
                </>
              ) : (
                <FieldEdit label="Segmento" value={category} onChangeText={setCategory} placeholder="Ex.: Cafeteria, Eventos" />
              )}
              <FieldEdit label="Cidade" value={city} onChangeText={setCity} placeholder="Ex.: São Paulo" />
              <FieldEdit label="Estado" value={state} onChangeText={setState} placeholder="Ex.: SP" />
              <FieldEdit label="Telefone" value={phone} onChangeText={setPhone} placeholder="+55 11 ..." keyboardType="phone-pad" />
              <FieldEdit label="Bio" value={bio} onChangeText={setBio} multiline placeholder="Conte um pouco sobre você" />
            </>
          ) : (
            <>
              <Row icon="briefcase-outline" label={isFreelancer ? "Cargo/Função" : "Segmento"} value={user.category || "—"} />
              {isFreelancer && <Row icon="ribbon-outline" label="Experiência" value={user.experience_years || "—"} />}
              <Row icon="location-outline" label="Cidade" value={[user.city, user.state].filter(Boolean).join(", ") || "—"} />
              <Row icon="call-outline" label="Telefone" value={user.phone || "—"} />
              <Row icon="chatbubble-ellipses-outline" label="Bio" value={user.bio || "—"} multiline />
            </>
          )}
        </View>

        {user.is_admin && (
          <Pressable testID="admin-cac-link" onPress={() => router.push("/admin-cac")} style={styles.adminBtn}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.brand} />
            <Text style={styles.adminText}>Revisar CACs</Text>
          </Pressable>
        )}

        <Pressable
          testID="logout-btn"
          onPress={async () => { await logout(); router.replace("/landing"); }}
          style={styles.logout}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.error} />
          <Text style={styles.logoutText}>Sair</Text>
        </Pressable>
      </ScrollView>

      <SelectModal
        visible={showCargo}
        title="Cargo/Função"
        options={CARGO_OPTIONS}
        selected={category}
        onSelect={setCategory}
        onClose={() => setShowCargo(false)}
      />
      <SelectModal
        visible={showExp}
        title="Nível de experiência"
        options={EXPERIENCE_LEVELS}
        selected={experience}
        onSelect={setExperience}
        onClose={() => setShowExp(false)}
      />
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
    alignItems: "center", justifyContent: "center", overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  cameraBadge: {
    position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderRadius: 15,
    backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: colors.surfaceTertiary,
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
  adminBtn: {
    marginTop: spacing.lg, marginHorizontal: spacing.xl, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: spacing.sm,
    paddingVertical: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.brand,
  },
  adminText: { color: colors.brand, fontWeight: "500" },
  logout: {
    marginTop: spacing.md, marginHorizontal: spacing.xl, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: spacing.sm,
    paddingVertical: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.error,
  },
  logoutText: { color: colors.error, fontWeight: "500" },
});
