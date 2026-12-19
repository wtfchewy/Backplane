import { View } from "react-native";

import { AppText as Text } from "./ui/AppText";
import { BackplaneMark } from "./BackplaneMark";

export function BrandMark() {
  return (
    <View className="flex-row items-center gap-3">
      <BackplaneMark colorClassName="accent-icon" size={36} />
      <Text className="text-lg font-t3-bold tracking-[-0.4px] text-foreground">{"Backplane"}</Text>
    </View>
  );
}
