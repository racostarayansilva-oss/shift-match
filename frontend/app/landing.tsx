import { useRef, useState, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, Dimensions, ScrollView, NativeSyntheticEvent, NativeScrollEvent, type ScrollViewInstance } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Redirect, useRouter } from "expo-router";
import { useAuth } from "@/src/auth-context";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, spacing, radius } from "@/src/theme";
import { Logo } from "@/src/components/Logo";

const { width } = Dimensions.get("window");
const CARD_W = width - spacing.xl * 2;

const ROLES = [
  { title: "Garçom", img: "https://images.unsplash.com/photo-1566670735914-b2038696981d?crop=entropy&cs=srgb&fm=jpg&w=800&q=80" },
  { title: "Recepcionista", img: "https://images.unsplash.com/photo-1627931539006-d5c4677e05ea?crop=entropy&cs=srgb&fm=jpg&w=800&q=80" },
  { title: "Motoboy", img: "https://images.unsplash.com/photo-1587476351660-e9fa4bb8b26c?w=800&q=80" },
  { title: "Atendente", img: "https://images.unsplash.com/photo-1521737604893-d14cc237f11d?w=800&q=80" },
  { title: "Orador", img: "https://images.unsplash.com/photo-1475721027785-f74eccf877e2?w=800&q=80" },
];

export default function Landing() {
  const router = useRouter();
  const { user } = useAuth();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      const next = (idx + 1) % ROLES.length;
      scrollRef.current?.scrollTo({ x: next * (CARD_W + spacing.md), animated: true });
      setIdx(next);
    }, 3200);
    return () => clearInterval(t);
  }, [idx]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / (CARD_W + spacing.md));
    setIdx(i);
  };

  // Logged in already (e.g. back button from inside the app): the welcome screen is not for them.
  if (user) return <Redirect href="/" />;

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Logo size={72} style={{ marginLeft: -8 }} testID="landing-brand" />
        <Text style={styles.tagline}>Turnos que dão certo.</Text>
      </View>

      <View style={styles.heroWrap}>
        <Text style={styles.heroTitle}>Sua próxima diária{"\n"}começa aqui.</Text>
        <Text style={styles.heroSub}>Marketplace de mão de obra temporária que conecta empresas e freelancers em minutos.</Text>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled={false}
        snapToInterval={CARD_W + spacing.md}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.carouselContent}
        onMomentumScrollEnd={onScrollEnd}
        testID="landing-carousel"
      >
        {ROLES.map((r, i) => (
          <View key={r.title} style={styles.card} testID={`role-card-${i}`}>
            <Image source={{ uri: r.img }} style={styles.cardImg} contentFit="cover" />
            <LinearGradient
              colors={["transparent", "rgba(10,55,64,0.85)"]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.cardCaption}>
              <Text style={styles.cardTitle}>{r.title}</Text>
              <Text style={styles.cardPay}>a partir de <Text style={{ color: colors.brandPrimary }}>R$ 150</Text> / turno</Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.dots}>
        {ROLES.map((_, i) => (
          <View key={i} style={[styles.dot, i === idx && styles.dotActive]} />
        ))}
      </View>

      <View style={styles.ctaWrap}>
        <Pressable
          testID="landing-signup-btn"
          onPress={() => router.push({ pathname: "/auth", params: { mode: "signup" } })}
          style={({ pressed }) => [styles.ctaPrimary, pressed && { opacity: 0.9 }]}
        >
          <Text style={styles.ctaPrimaryText}>Criar conta</Text>
        </Pressable>
        <Pressable
          testID="landing-login-btn"
          onPress={() => router.push({ pathname: "/auth", params: { mode: "login" } })}
          style={({ pressed }) => [styles.ctaSecondary, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.ctaSecondaryText}>Já tenho conta</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.xl, paddingTop: spacing.md },
  brand: { fontSize: 22, fontWeight: "500", color: colors.brand },
  tagline: { fontSize: 13, color: colors.muted, marginTop: 2 },
  heroWrap: { paddingHorizontal: spacing.xl, marginTop: spacing.xl, marginBottom: spacing.lg },
  heroTitle: { fontSize: 30, lineHeight: 36, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  heroSub: { fontSize: 15, color: colors.onSurfaceSecondary, marginTop: spacing.sm, lineHeight: 22 },
  carouselContent: { paddingHorizontal: spacing.xl, gap: spacing.md },
  card: {
    width: CARD_W,
    height: 260,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.surfaceTertiary,
  },
  cardImg: { width: "100%", height: "100%" },
  cardCaption: { position: "absolute", left: spacing.lg, right: spacing.lg, bottom: spacing.lg },
  cardTitle: { color: "#fff", fontSize: 26, fontWeight: "500", letterSpacing: -0.3 },
  cardPay: { color: "rgba(255,255,255,0.9)", fontSize: 13, marginTop: spacing.xs },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: spacing.md },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotActive: { width: 20, backgroundColor: colors.brandPrimary },
  ctaWrap: { paddingHorizontal: spacing.xl, marginTop: "auto", paddingTop: spacing.xl, gap: spacing.md },
  ctaPrimary: {
    backgroundColor: colors.brand,
    paddingVertical: 16,
    borderRadius: radius.pill,
    alignItems: "center",
  },
  ctaPrimaryText: { color: "#fff", fontSize: 16, fontWeight: "500" },
  ctaSecondary: { alignItems: "center", paddingVertical: 8 },
  ctaSecondaryText: { color: colors.brand, fontSize: 15, fontWeight: "500" },
});
