import { Image, type ImageRef } from "expo-image";
import { useEffect, useLayoutEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { useLaunchSplashHidden } from "../../lib/launch-splash";
import { useControlTheme } from "./useControlTheme";

type Scheme = "light" | "dark";

const sources = {
  dark: require("../../../assets/splash/mark-dark.png"),
  light: require("../../../assets/splash/mark-light.png"),
} satisfies Record<Scheme, number>;

/** The width app.config.ts gives the launch splash's image. */
const MARK_SIZE = 148;
const DURATION_MS = 620;

const decoded: Partial<Record<Scheme, ImageRef>> = {};

/**
 * Decodes the mark before Welcome opens over the launch splash. A decoded image draws in the
 * frame its view mounts; a source loads a few frames later, which shows as a blank flash.
 */
export async function preloadWelcomeArt(scheme: Scheme) {
  decoded[scheme] ??= await Image.loadAsync(sources[scheme]);
}

/** The mark starts where the launch splash drew it and rises into its place as the text appears. */
export function WelcomeIntro({ children }: { children: ReactNode }) {
  const window = useWindowDimensions();
  const reduced = useReducedMotion();
  const { colorScheme } = useControlTheme();
  const splashHidden = useLaunchSplashHidden();
  const slot = useRef<ComponentRef<typeof View>>(null);
  const progress = useSharedValue(reduced ? 1 : 0);
  const drop = useSharedValue(0);
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: drop.get() * (1 - progress.get()) }],
  }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, progress.get() * 2 - 1),
  }));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Measure the slot before the first paint so Welcome's first frame sits exactly on the launch splash.
  useLayoutEffect(() => {
    if (reduced || progress.get() > 0) return;
    slot.current?.measureInWindow((_, y, width, height) => {
      if (width > 0) drop.set(window.height / 2 - (y + height / 2));
    });
  }, [drop, progress, reduced, window.height, window.width]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Start the native clock once the splash is gone.
  useEffect(() => {
    if (!splashHidden || reduced) return;
    progress.set(withTiming(1, { duration: DURATION_MS, easing: Easing.inOut(Easing.cubic) }));
  }, [progress, reduced, splashHidden]);

  return (
    <>
      {/* Measured untransformed: measureInWindow reports transformed bounds. */}
      <View ref={slot} pointerEvents="none" style={{ width: MARK_SIZE, height: MARK_SIZE }}>
        <Animated.View style={markStyle}>
          <Image
            accessible={false}
            source={decoded[colorScheme] ?? sources[colorScheme]}
            contentFit="contain"
            transition={null}
            style={{ width: MARK_SIZE, height: MARK_SIZE }}
          />
        </Animated.View>
      </View>
      <Animated.View className="mt-4 w-full max-w-[432px] items-center px-6" style={contentStyle}>
        {children}
      </Animated.View>
    </>
  );
}
