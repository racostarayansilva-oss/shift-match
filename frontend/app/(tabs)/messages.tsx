import { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, RefreshControl } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { api } from "@/src/api";
import { Logo } from "@/src/components/Logo";

type Conversation = {
  application_id: string;
  gig_title: string;
  gig_date: string;
  status: string;
  counterpart_name: string;
  counterpart_avatar?: string | null;
  last_message: { content: string; created_at: string; sender_id: string } | null;
  unread_count: number;
};

export default function Messages() {
  const router = useRouter();
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    // A failed 5 s refresh keeps the list on screen instead of showing "no conversations".
    try { setConvs(await api.listConversations()); setLoadFailed(false); } catch { setLoadFailed(true); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useFocusEffect(useCallback(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]));

  const renderRow = ({ item }: { item: Conversation }) => {
    const initials = (item.counterpart_name || "?").slice(0, 2).toUpperCase();
    const preview = item.last_message?.content || "Comece a conversa";
    return (
      <Pressable
        testID={`conv-${item.application_id}`}
        onPress={() => router.push({ pathname: "/chat/[appId]", params: { appId: item.application_id, name: item.counterpart_name } })}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceSecondary }]}
      >
        <View style={styles.avatar}>
          {item.counterpart_avatar ? (
            <Image source={{ uri: `data:image/jpeg;base64,${item.counterpart_avatar}` }} style={styles.avatarImg} contentFit="cover" />
          ) : (
            <Text style={styles.avatarText}>{initials}</Text>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.topLine}>
            <Text style={styles.name} numberOfLines={1}>{item.counterpart_name}</Text>
            {item.status === "history" && (
              <View style={styles.doneChip}><Text style={styles.doneChipText}>Concluído</Text></View>
            )}
          </View>
          <Text style={styles.gigTitle} numberOfLines={1}>{item.gig_title}</Text>
          <Text style={styles.preview} numberOfLines={1}>{preview}</Text>
        </View>
        {item.unread_count > 0 && (
          <View style={styles.unread} testID={`unread-${item.application_id}`}>
            <Text style={styles.unreadText}>{item.unread_count}</Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Logo size={36} />
        </View>
        <Text style={styles.h1}>Mensagens</Text>
        <Text style={styles.h1Sub}>Combine detalhes do turno diretamente aqui</Text>
      </View>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} /></View>
      ) : convs.length === 0 && loadFailed ? (
        <View style={styles.center} testID="convs-load-error">
          <Ionicons name="cloud-offline-outline" size={48} color={colors.borderStrong} />
          <Text style={styles.emptyTitle}>Não foi possível carregar as conversas</Text>
          <Text style={styles.emptySub}>Confira sua conexão. Tentamos de novo sozinhos a cada poucos segundos.</Text>
        </View>
      ) : convs.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="chatbubbles-outline" size={48} color={colors.borderStrong} />
          <Text style={styles.emptyTitle}>Nenhuma conversa ainda</Text>
          <Text style={styles.emptySub}>O chat é liberado assim que uma candidatura é aprovada.</Text>
        </View>
      ) : (
        <FlatList
          data={convs}
          keyExtractor={i => i.application_id}
          renderItem={renderRow}
          contentContainerStyle={{ paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.brand} />}
          testID="conversations-list"
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.md },
  headerTopRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.sm },
  h1: { fontSize: 26, fontWeight: "500", color: colors.brand, letterSpacing: -0.5 },
  h1Sub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  row: {
    flexDirection: "row", gap: spacing.md, alignItems: "center",
    paddingHorizontal: spacing.xl, paddingVertical: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { color: "#fff", fontWeight: "500" },
  topLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontSize: 15, color: colors.onSurface, fontWeight: "500", flexShrink: 1 },
  doneChip: { backgroundColor: colors.brandTertiary, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  doneChipText: { fontSize: 10, color: colors.brand, fontWeight: "500" },
  gigTitle: { fontSize: 12, color: colors.brandPrimary, fontWeight: "500", marginTop: 2 },
  preview: { fontSize: 13, color: colors.muted, marginTop: 2 },
  unread: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  unreadText: { color: "#fff", fontSize: 11, fontWeight: "500" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingHorizontal: spacing.xl },
  emptyTitle: { fontSize: 16, color: colors.onSurface, fontWeight: "500", marginTop: spacing.md },
  emptySub: { fontSize: 13, color: colors.muted, textAlign: "center" },
});
