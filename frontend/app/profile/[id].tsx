import { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius, shadow } from "@/src/theme";
import { api } from "@/src/api";

type PublicProfile = {
  id: string;
  full_name: string;
  profile_type: string;
  category?: string;
  experience_years?: string;
  city?: string;
  state?: string;
  bio?: string;
  avatar_base64?: string | null;
  company_name?: string;
  rating_average: number;
  rating_count: number;
};

function Stars({ rating }: { rating: number }) {
  const full = Math.floor(rating);
  const half = rating - full >= 0.5;
  const empty = 5 - full - (half ? 1 : 0);
  return (
    <View style={styles.starsRow}>
      {Array.from({ length: full }).map((_, i) => (
        <Ionicons key={`f${i}`} name="star" size={20} color={colors.brandPrimary} />
      ))}
      {half && <Ionicons name="star-half" size={20} color={colors.brandPrimary} />}
      {Array.from({ length: empty }).map((_, i) => (
        <Ionicons key={`e${i}`} name="star-outline" size={20} color={colors.borderStrong} />
      ))}
    </View>
  );
}

export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      setLoading(true);
      api.getPublicProfile(id as string)
        .then(setProfile)
        .catch(() => setProfile(null))
        .finally(() => setLoading(false));
    }, [id])
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.center}>
          <Ionicons name="person-outline" size={48} color={colors.borderStrong} />
          <Text style={styles.emptyText}>Perfil não encontrado</Text>
          <Pressable onPress={() => router.back()} style={styles.backBtnAlt}>
            <Text style={styles.backBtnAltText}>Voltar</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const initials = (profile.full_name || "?").slice(0, 2).toUpperCase();
  const avatarUri = profile.avatar_base64
    ? `data:image/jpeg;base64,${profile.avatar_base64}`
    : null;
  const isFreelancer = profile.profile_type === "freelancer";
  const locationParts = [profile.city, profile.state].filter(Boolean);
  const locationStr = locationParts.length > 0 ? locationParts.join(", ") : null;

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Header bar */}
        <View style={styles.headerBar}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} testID="profile-back">
            <Ionicons name="chevron-back" size={22} color={colors.brand} />
          </Pressable>
          <Text style={styles.headerTitle}>Perfil</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Hero */}
        <View style={styles.hero}>
          <View style={styles.avatar}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} contentFit="cover" />
            ) : (
              <Text style={styles.avatarText}>{initials}</Text>
            )}
          </View>
          <Text style={styles.name}>{profile.full_name}</Text>
          <View style={styles.typePill}>
            <Ionicons
              name={isFreelancer ? "person" : "business"}
              size={12}
              color={colors.brand}
            />
            <Text style={styles.typePillText}>
              {isFreelancer ? "Freelancer" : "Empresa"}
            </Text>
          </View>
        </View>

        {/* Rating */}
        <View style={styles.ratingCard}>
          <Stars rating={profile.rating_average} />
          <Text style={styles.ratingLabel}>
            {profile.rating_count === 0
              ? "Sem avaliações ainda"
              : `${profile.rating_average.toFixed(1)} · ${profile.rating_count} avaliaç${profile.rating_count === 1 ? "ão" : "ões"}`}
          </Text>
        </View>

        {/* Details */}
        <View style={styles.detailsCard}>
          <Text style={styles.sectionTitle}>Detalhes</Text>

          {isFreelancer && profile.category ? (
            <DetailRow icon="briefcase-outline" label="Cargo/Função" value={profile.category} />
          ) : !isFreelancer && profile.company_name ? (
            <DetailRow icon="business-outline" label="Empresa" value={profile.company_name} />
          ) : null}

          {isFreelancer && profile.experience_years ? (
            <DetailRow icon="ribbon-outline" label="Experiência" value={profile.experience_years} />
          ) : null}

          {locationStr ? (
            <DetailRow icon="location-outline" label="Localização" value={locationStr} />
          ) : null}

          {profile.bio ? (
            <View style={styles.bioSection}>
              <View style={styles.detailIconRow}>
                <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.brand} />
                <Text style={styles.detailLabel}>Sobre</Text>
              </View>
              <Text style={styles.bioText}>{profile.bio}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={18} color={colors.brand} />
      <View style={{ flex: 1 }}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.xl },
  emptyText: { fontSize: 15, color: colors.muted },
  headerBar: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  headerTitle: { fontSize: 17, fontWeight: "500", color: colors.brand },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceSecondary,
    alignItems: "center", justifyContent: "center",
  },
  backBtnAlt: {
    marginTop: spacing.md, paddingHorizontal: 20, paddingVertical: 10,
    backgroundColor: colors.brand, borderRadius: radius.pill,
  },
  backBtnAltText: { color: "#fff", fontWeight: "500" },

  hero: {
    alignItems: "center", paddingTop: spacing.lg, paddingBottom: spacing.xl,
  },
  avatar: {
    width: 100, height: 100, borderRadius: 50, backgroundColor: colors.brand,
    alignItems: "center", justifyContent: "center", overflow: "hidden",
    ...shadow.card,
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { color: "#fff", fontSize: 36, fontWeight: "500", letterSpacing: -0.5 },
  name: { fontSize: 24, fontWeight: "500", color: colors.brand, marginTop: spacing.md, letterSpacing: -0.3 },
  typePill: {
    flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.brandTertiary,
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, marginTop: spacing.sm,
  },
  typePillText: { fontSize: 12, color: colors.brand, fontWeight: "500" },

  ratingCard: {
    marginHorizontal: spacing.xl, padding: spacing.lg, borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary, alignItems: "center", gap: spacing.sm,
  },
  starsRow: { flexDirection: "row", gap: 2 },
  ratingLabel: { fontSize: 13, color: colors.muted, fontWeight: "500" },

  detailsCard: {
    margin: spacing.xl, padding: spacing.lg, borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
  },
  sectionTitle: { fontSize: 16, fontWeight: "500", color: colors.brand, marginBottom: spacing.md },
  detailRow: {
    flexDirection: "row", gap: spacing.md, alignItems: "center",
    paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  detailIconRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  detailLabel: { fontSize: 12, color: colors.muted },
  detailValue: { fontSize: 15, color: colors.onSurface, marginTop: 2 },
  bioSection: {
    paddingTop: spacing.md,
  },
  bioText: { fontSize: 14, color: colors.onSurfaceSecondary, lineHeight: 21, marginTop: spacing.sm },
});
