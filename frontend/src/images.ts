import { Alert, Linking } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { notify } from "@/src/dialogs";

const MAX_DECODE = 2048;

type Options = {
  /** Shape of the saved photo: the middle of the picture is kept (no crop screen to go through). */
  aspect: [number, number];
  /** The saved photo is shrunk to at most this width. */
  maxWidth: number;
};

/**
 * Picks a photo and returns it as a small JPEG in base64, or null when cancelled.
 * The web picker ignores quality and cropping, so every photo is resized here:
 * a full-size phone photo would make the request too big and slow every gig list.
 */
export async function pickImageBase64(from: "camera" | "library", { aspect, maxWidth }: Options): Promise<string | null> {
  try {
    const perm = from === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) {
        const label = from === "camera" ? "câmera" : "galeria";
        Alert.alert("Permissão necessária", `Ative o acesso à ${label} nas configurações do celular.`, [
          { text: "Cancelar", style: "cancel" },
          { text: "Abrir configurações", onPress: () => Linking.openSettings() },
        ]);
      }
      return null;
    }
    // No allowsEditing: Android's crop screen confirms the choice with a "Cortar" button, which
    // people read as "cut" and not as "use this photo". The photo is centred and cut here instead.
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
    const res = from === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets?.[0];
    if (!asset?.uri) return null;

    // A 50-108 MP photo decoded at full size can run a cheap phone out of memory: decode it
    // already shrunk, then measure what was actually decoded and crop on those numbers.
    const loaded = await ImageManipulator.manipulate(asset.uri, { maxWidth: MAX_DECODE, maxHeight: MAX_DECODE }).renderAsync();
    const ctx = ImageManipulator.manipulate(loaded);
    const { width: w, height: h } = loaded;
    const target = aspect[0] / aspect[1];
    const cropW = Math.min(w, Math.floor(h * target));
    const cropH = Math.min(h, Math.floor(w / target));
    ctx.crop({ originX: Math.floor((w - cropW) / 2), originY: Math.floor((h - cropH) / 2), width: cropW, height: cropH });
    if (cropW > maxWidth) ctx.resize({ width: maxWidth });
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
    return out.base64 ?? null;
  } catch {
    notify("Erro", "Não foi possível abrir a imagem.");
    return null;
  }
}

/** Avatar: square, small. */
export function pickAvatar(from: "camera" | "library"): Promise<string | null> {
  return pickImageBase64(from, { aspect: [1, 1], maxWidth: 512 });
}
