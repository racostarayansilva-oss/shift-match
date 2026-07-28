import { Image, ImageStyle } from "expo-image";
import { View, StyleProp, ViewStyle } from "react-native";

const source = require("../../assets/brand/logo.png");

type Props = {
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Logo({ size = 40, style, testID }: Props) {
  return (
    <View testID={testID} style={[{ width: size, height: size }, style]}>
      <Image
        source={source}
        style={{ width: "100%", height: "100%" } as ImageStyle}
        contentFit="contain"
        transition={0}
      />
    </View>
  );
}
