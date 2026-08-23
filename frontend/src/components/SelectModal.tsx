import { Modal, View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";

export function SelectField({
  label, value, placeholder, onPress, testID,
}: {
  label: string; value?: string; placeholder?: string; onPress: () => void; testID?: string;
}) {
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable onPress={onPress} style={styles.field} testID={testID}>
        <Text style={[styles.fieldText, !value && { color: colors.muted }]} numberOfLines={1}>
          {value || placeholder || "Selecionar"}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
    </View>
  );
}

export function SelectModal({
  visible, title, options, selected, onSelect, onClose,
}: {
  visible: boolean; title: string; options: string[]; selected?: string;
  onSelect: (v: string) => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>{title}</Text>
          <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
            {options.map(opt => (
              <Pressable
                key={opt}
                onPress={() => { onSelect(opt); onClose(); }}
                style={styles.option}
                testID={`opt-${opt}`}
              >
                <Text style={[styles.optionText, selected === opt && styles.optionTextActive]}>{opt}</Text>
                {selected === opt && <Ionicons name="checkmark" size={18} color={colors.brandPrimary} />}
              </Pressable>
            ))}
            <View style={{ height: spacing.xl }} />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, color: colors.muted },
  field: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: 12, marginTop: 6,
    backgroundColor: colors.surfaceSecondary,
  },
  fieldText: { flex: 1, fontSize: 15, color: colors.onSurface },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.lg,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginBottom: spacing.md },
  sheetTitle: { fontSize: 16, fontWeight: "500", color: colors.brand, marginBottom: spacing.sm },
  option: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  optionText: { fontSize: 15, color: colors.onSurfaceSecondary },
  optionTextActive: { color: colors.brand, fontWeight: "600" },
});
