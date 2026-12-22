import { Modal, View, Text, Pressable, StyleSheet, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, radius } from "@/src/theme";
import { pickAvatar } from "@/src/images";

/** Tapping the profile photo opens this: take a photo, pick one, or remove the current one.
 *  A bottom sheet, since Android's alert shows at most three buttons. */
export function PhotoMenu({
  visible, hasPhoto, onClose, onPicked, onRemove,
}: {
  visible: boolean; hasPhoto: boolean; onClose: () => void;
  onPicked: (base64: string) => void; onRemove: () => void;
}) {
  // The picker opens only after the sheet has slid away: started while a Modal is still
  // closing, iOS does not show it at all (and Android may flash the sheet).
  const pick = (from: "camera" | "library") => {
    onClose();
    setTimeout(async () => {
      const b64 = await pickAvatar(from);
      if (b64) onPicked(b64);
    }, 400);
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <Text style={styles.title}>Foto de perfil</Text>
          {Platform.OS !== "web" && (
            <Option icon="camera-outline" label="Tirar foto" onPress={() => pick("camera")} testID="photo-camera" />
          )}
          <Option icon="images-outline" label={hasPhoto ? "Trocar pela galeria" : "Escolher da galeria"}
            onPress={() => pick("library")} testID="photo-library" />
          {hasPhoto && (
            <Option icon="trash-outline" label="Excluir foto" danger
              onPress={() => { onClose(); onRemove(); }} testID="photo-remove" />
          )}
          <Option icon="close" label="Cancelar" onPress={onClose} testID="photo-cancel" muted />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Option({ icon, label, onPress, danger, muted, testID }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; danger?: boolean; muted?: boolean; testID?: string;
}) {
  const color = danger ? colors.error : muted ? colors.muted : colors.onSurface;
  return (
    <Pressable onPress={onPress} style={styles.option} testID={testID}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.optionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xl,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginBottom: spacing.md },
  title: { fontSize: 16, fontWeight: "500", color: colors.brand, marginBottom: spacing.sm },
  option: {
    flexDirection: "row", alignItems: "center", gap: spacing.md,
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.divider,
  },
  optionText: { fontSize: 15 },
});
