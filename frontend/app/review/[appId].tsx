import { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, ScrollView,
  KeyboardAvoidingView, Platform, Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";

export default function ReviewScreen() {
  const router = useRouter();
  const { appId, name, gigTitle } = useLocalSearchParams<{ appId: string; name?: string; gigTitle?: string }>();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (rating === 0) { Alert.alert("Avaliação", "Escolha uma nota de 1 a 5 estrelas."); return; }
    setSubmitting(true);
    try {
      await api.submitReview(appId as string, rating, comment);
      router.back();
    } catch (e: any) {
      Alert.alert("Erro", e?.message || "Não foi possível enviar a avaliação");
    } finally { setSubmitting(false); }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ padding: spacing.xl }}>
          <Pressable onPress={() => router.back()} testID="review-back" style={styles.back}>
            <Ionicons name="chevron-back" size={26} color={colors.brand} />
          </Pressable>
          <Text style={styles.h1}>Avaliar</Text>
          <Text style={styles.sub}>Como foi sua experiência com <Text style={{ color: colors.brand, fontWeight: "500" }}>{name || "o parceiro"}</Text>?</Text>
          {gigTitle ? <Text style={styles.gigLine}>{gigTitle}</Text> : null}

          <View style={styles.starsRow} testID="stars-row">
            {[1, 2, 3, 4, 5].map(n => (
              <Pressable key={n} onPress={() => setRating(n)} testID={`star-${n}`}>
                <Ionicons
                  name={n <= rating ? "star" : "star-outline"}
                  size={48}
                  color={n <= rating ? colors.brandPrimary : colors.borderStrong}
                />
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Comentário (opcional)</Text>
          <TextInput
            testID="review-comment"
            value={comment}
            onChangeText={setComment}
            multiline
            placeholder="Conte como foi o turno..."
            placeholderTextColor={colors.muted}
            style={styles.textarea}
          />

          <Pressable
            testID="review-submit"
            onPress={submit}
            disabled={submitting || rating === 0}
            style={({ pressed }) => [styles.cta, (submitting || rating === 0) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
          >
            {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Enviar avaliação</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  back: { alignSelf: "flex-start", marginBottom: spacing.md, padding: 4 },
  h1: { fontSize: 26, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  sub: { fontSize: 14, color: colors.muted, marginTop: spacing.xs },
  gigLine: { fontSize: 13, color: colors.brandPrimary, marginTop: spacing.xs, fontWeight: "500" },
  starsRow: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.xl, paddingHorizontal: spacing.md },
  label: { fontSize: 13, color: colors.onSurfaceSecondary, marginTop: spacing.xl, marginBottom: spacing.xs, fontWeight: "500" },
  textarea: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    padding: spacing.md, minHeight: 120, textAlignVertical: "top",
    backgroundColor: colors.surfaceSecondary, color: colors.onSurface, fontSize: 15,
  },
  cta: {
    marginTop: spacing.xl, backgroundColor: colors.brand, paddingVertical: 16,
    borderRadius: radius.pill, alignItems: "center",
  },
  ctaText: { color: "#fff", fontSize: 16, fontWeight: "500" },
});
