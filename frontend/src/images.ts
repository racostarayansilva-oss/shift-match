import { Alert, Linking, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { notify } from "@/src/dialogs";

type Options = {
  /** Crop shape offered by the picker (ignored on the web). */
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
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect, quality: 1 };
    const res = from === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets?.[0];
    if (!asset?.uri) return null;

    const ctx = ImageManipulator.manipulate(asset.uri);
    if (!asset.width || asset.width > maxWidth) ctx.resize({ width: maxWidth });
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
    return out.base64 ?? null;
  } catch {
    notify("Erro", "Não foi possível abrir a imagem.");
    return null;
  }
}

/** Avatar: on the web there is no camera choice, so it goes straight to the files. */
export function chooseAvatar(onPicked: (b64: string) => void) {
  const pick = async (from: "camera" | "library") => {
    const b64 = await pickImageBase64(from, { aspect: [1, 1], maxWidth: 512 });
    if (b64) onPicked(b64);
  };
  if (Platform.OS === "web") { pick("library"); return; }
  Alert.alert("Foto de perfil", "Escolha a origem da imagem", [
    { text: "Tirar foto", onPress: () => pick("camera") },
    { text: "Escolher da galeria", onPress: () => pick("library") },
    { text: "Cancelar", style: "cancel" },
  ]);
}
