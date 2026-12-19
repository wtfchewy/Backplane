import { useAtomValue } from "@effect/atom-react";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useGT } from "gt-react-native";
import { useEffect } from "react";
import { Pressable, StatusBar, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { WelcomeIntro } from "../../components/ui/WelcomeIntro";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { releaseLaunchSplashForWelcome } from "../../lib/launch-splash";
import { environmentCatalog } from "../../connection/catalog";
import { waitingPairingsAtom } from "../../connection/saved-pairings";

// Backgrounds match the native splash and the edges of the welcome artwork.
const palettes = {
  dark: {
    background: "#000000",
    foreground: "#ffffff",
    muted: "#aaa9b2",
    statusBar: "light-content",
  },
  light: {
    background: "#ffffff",
    foreground: "#000000",
    muted: "#6c6b74",
    statusBar: "dark-content",
  },
} as const;

export function WelcomeRouteScreen() {
  const gt = useGT();
  const navigation = useNavigation<NativeStackNavigationProp<ReactNavigation.RootParamList>>();
  const insets = useSafeAreaInsets();
  const pair = gt`Pair a hub`;
  const focused = useIsFocused();
  const colors = palettes[useControlTheme().colorScheme];
  const paired = useAtomValue(
    environmentCatalog.catalogValueAtom,
    (catalog) => catalog.entries.size > 0,
  );

  const waiting = useAtomValue(waitingPairingsAtom).join(", ");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- React mounts Welcome before iOS presents it; hiding the launch splash before then shows what is under it.
  useEffect(
    () =>
      navigation.addListener("transitionEnd", (event) => {
        if (event.data.closing) return;
        releaseLaunchSplashForWelcome();
      }),
    [navigation],
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pairing finishes on the screen above this one, which first returns here
  useEffect(() => {
    if (focused && paired) navigation.goBack();
  }, [focused, navigation, paired]);

  return (
    <View className="flex-1" style={{ backgroundColor: colors.background }}>
      {focused ? <StatusBar barStyle={colors.statusBar} /> : null}
      <ScreenScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          alignItems: "center",
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 20) + 24,
        }}
      >
        <WelcomeIntro>
          <Text
            accessibilityRole="header"
            className="text-center font-t3-bold"
            style={{ fontSize: 32, lineHeight: 39, letterSpacing: -1.25, color: colors.foreground }}
          >
            {gt`Welcome to ${{ product: "Backplane" }}`}
          </Text>
          <Text
            className="mt-3 max-w-[280px] text-center"
            style={{ fontSize: 17, lineHeight: 24, color: colors.muted }}
          >
            {gt`Your boards, parts and agents, from the computer they run on.`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pair}
            accessibilityHint={gt`Pair with a QR code or address`}
            onPress={() => navigation.navigate("ConnectionsNew")}
            className="mt-9 min-h-[54px] w-full flex-row items-center justify-center gap-2.5 rounded-[18px] px-4 py-3 active:opacity-75"
            style={{ backgroundColor: colors.foreground }}
          >
            <Text
              className="shrink text-center font-t3-bold"
              style={{ fontSize: 17, color: colors.background }}
            >
              {pair}
            </Text>
            <SymbolView
              name="arrow.right"
              size={17}
              weight="semibold"
              tintColor={colors.background}
            />
          </Pressable>
          <Text
            className="mt-5 max-w-[300px] text-center"
            style={{ fontSize: 15, lineHeight: 21, color: colors.muted }}
          >
            {waiting
              ? gt`${{ hubs: waiting }} is already paired with this device but does not answer yet. Check that it is running and up to date; it appears here by itself.`
              : gt`Install Backplane on your Mac, Windows or Linux computer first, then open Settings, Devices there.`}
          </Text>
        </WelcomeIntro>
      </ScreenScrollView>
    </View>
  );
}
