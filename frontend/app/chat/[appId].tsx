import { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput, ActivityIndicator,
} from "react-native";
import { KeyboardAvoidingView, KeyboardEvents } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { formatMoney } from "@/src/money";
import { api } from "@/src/api";
import { notify } from "@/src/dialogs";
import { useAuth } from "@/src/auth-context";

type Message = {
  id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  created_at: string;
};

export default function Chat() {
  const router = useRouter();
  const { appId, name } = useLocalSearchParams<{ appId: string; name?: string }>();
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  // Shown instead of "Comece a conversa" when the chat could not be opened (no signal, chat closed).
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const listRef = useRef<FlatList<Message>>(null);
  // The 3 s refresh only scrolls when a new message arrived and the reader is already at the bottom,
  // so reading older messages is not interrupted.
  const lastIdRef = useRef<string | null>(null);
  const atBottomRef = useRef(true);

  const load = useCallback(async (silent = false, forceScroll = false) => {
    try {
      const res: any = await api.getMessages(appId as string);
      const list: Message[] = res.messages || [];
      setMessages(list);
      setMeta({ gig: res.gig, counterpart_name: res.counterpart_name });
      setLoadError(null);
      if (!silent) setLoading(false);
      const lastId = list.length ? list[list.length - 1].id : null;
      const changed = lastId !== lastIdRef.current;
      lastIdRef.current = lastId;
      if (!silent || forceScroll || (changed && atBottomRef.current)) {
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: silent }));
      }
    } catch (e: any) {
      if (!silent) {
        setLoadError(e?.message || "Não foi possível abrir a conversa. Confira sua conexão.");
        setLoading(false);
      }
    }
  }, [appId]);

  // The list shrinks when the keyboard opens: keep the latest messages in sight.
  useEffect(() => {
    const sub = KeyboardEvents.addListener("keyboardDidShow", () => {
      if (atBottomRef.current) listRef.current?.scrollToEnd({ animated: true });
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    load(false);
    const t = setInterval(() => load(true), 3000);
    return () => clearInterval(t);
  }, [load]);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setInput("");
    try {
      await api.sendMessage(appId as string, text);
      await load(true, true);
    } catch (e: any) {
      setInput(text);
      notify("Mensagem não enviada", e?.message || "Verifique sua internet e tente de novo.");
    } finally { setSending(false); }
  };

  const renderMsg = ({ item }: { item: Message }) => {
    const mine = item.sender_id === user?.id;
    return (
      <View style={[styles.bubbleRow, mine ? styles.rowRight : styles.rowLeft]}>
        <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
          <Text style={[styles.bubbleText, mine && { color: "#fff" }]}>{item.content}</Text>
          <Text style={[styles.bubbleTime, mine && { color: "rgba(255,255,255,0.65)" }]}>{formatTime(item.created_at)}</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} testID="chat-back">
          <Ionicons name="chevron-back" size={22} color={colors.brand} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerName} numberOfLines={1}>{meta?.counterpart_name || name || "Conversa"}</Text>
          {meta?.gig?.title && <Text style={styles.headerGig} numberOfLines={1}>{meta.gig.title}</Text>}
        </View>
        {meta?.gig?.pay && (
          <View style={styles.payChip}>
            <Text style={styles.payChipText}>R$ {formatMoney(meta.gig.pay)}</Text>
          </View>
        )}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={0}>
        {loading ? (
          <View style={styles.center}><ActivityIndicator color={colors.brand} /></View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyboardShouldPersistTaps="handled"
            onScroll={e => {
              const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
              atBottomRef.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
            }}
            scrollEventThrottle={100}
            keyExtractor={m => m.id}
            renderItem={renderMsg}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1, justifyContent: messages.length === 0 ? "center" : "flex-start" }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="chatbubble-ellipses-outline" size={40} color={colors.borderStrong} />
                <Text style={styles.emptyText}>{loadError || "Comece a conversa por aqui."}</Text>
              </View>
            }
            testID="messages-list"
          />
        )}

        <View style={styles.inputBar}>
          <TextInput
            testID="chat-input"
            style={styles.input}
            placeholder="Escreva uma mensagem..."
            placeholderTextColor={colors.muted}
            value={input}
            onChangeText={setInput}
            multiline
          />
          <Pressable testID="chat-send" onPress={send} disabled={sending || !input.trim()}
            style={[styles.sendBtn, (!input.trim() || sending) && { opacity: 0.5 }]}>
            {sending ? <ActivityIndicator color="#fff" /> : <Ionicons name="arrow-up" size={20} color="#fff" />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function formatTime(iso: string) {
  try { return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceSecondary },
  header: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.md,
    backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerName: { fontSize: 16, fontWeight: "500", color: colors.brand },
  headerGig: { fontSize: 12, color: colors.muted, marginTop: 1 },
  payChip: { backgroundColor: colors.brandTertiary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  payChipText: { color: colors.brand, fontSize: 12, fontWeight: "500" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  bubbleRow: { flexDirection: "row", marginVertical: 2 },
  rowLeft: { justifyContent: "flex-start" },
  rowRight: { justifyContent: "flex-end" },
  bubble: {
    maxWidth: "78%", padding: spacing.sm, paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
  },
  bubbleMine: { backgroundColor: colors.brand, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: colors.surface, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: colors.border },
  bubbleText: { fontSize: 14, color: colors.onSurface, lineHeight: 20 },
  bubbleTime: { fontSize: 10, color: colors.muted, marginTop: 4, alignSelf: "flex-end" },
  inputBar: {
    flexDirection: "row", alignItems: "flex-end", gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.divider,
  },
  input: {
    flex: 1, borderRadius: radius.lg, backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: 14, color: colors.onSurface,
    maxHeight: 120, borderWidth: 1, borderColor: colors.border,
  },
  sendBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandPrimary,
    alignItems: "center", justifyContent: "center",
  },
  emptyBox: { alignItems: "center", gap: spacing.sm },
  emptyText: { color: colors.muted, fontSize: 13 },
});
