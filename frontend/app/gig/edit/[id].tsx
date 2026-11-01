import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing } from "@/src/theme";
import { api } from "@/src/api";
import { GigForm } from "@/src/components/GigForm";

export default function EditGig() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [gig, setGig] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.getGig(id as string)
      .then(g => { if (alive) setGig(g); })
      .catch(e => { if (alive) setLoadError(e?.message || "Vaga não encontrada"); });
    return () => { alive = false; };
  }, [id]);

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn} testID="edit-back">
          <Ionicons name="chevron-back" size={22} color={colors.brand} />
        </Pressable>
        <Text style={styles.headerTitle}>Editar vaga</Text>
        <View style={{ width: 40 }} />
      </View>

      {!gig && !loadError && (
        <View style={styles.center}><ActivityIndicator color={colors.brand} /></View>
      )}
      {loadError && (
        <View style={styles.center}><Text style={styles.muted}>{loadError}</Text></View>
      )}
      {gig && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <GigForm
              initial={gig}
              submitLabel="Salvar alterações"
              testIDPrefix="edit"
              onSubmit={async (payload) => {
                await api.updateGig(gig.id, payload);
                router.back();
              }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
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
  scroll: { padding: spacing.xl, paddingBottom: 80 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  muted: { color: colors.muted },
});
