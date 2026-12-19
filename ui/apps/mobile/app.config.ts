import type { ExpoConfig } from "expo/config";

// Expo's TypeScript setup otherwise installs `typescript` on every start.
process.env.EXPO_NO_TYPESCRIPT_SETUP = "1";

// The installed app's identity: an update must keep it, or a phone loses its paired hubs.
const BUNDLE_IDENTIFIER = process.env.BACKPLANE_BUNDLE_ID || "dev.backplane.mobile";
const APPLE_TEAM_ID = process.env.BACKPLANE_APPLE_TEAM_ID;
const VERSION = process.env.BACKPLANE_VERSION || "0.17.1";
const BUILD_NUMBER = process.env.BACKPLANE_BUILD_NUMBER || "1";

const dmSansFonts = {
  regular: "@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf",
  medium: "@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf",
  bold: "@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf",
} as const;

const mesloFonts = {
  regular: "./assets/fonts/MesloLGS-NF-Regular.ttf",
  bold: "./assets/fonts/MesloLGS-NF-Bold.ttf",
} as const;

const microphonePermission =
  "Backplane records your voice while you dictate into a thread, and the sound of a video you take to attach.";

const config: ExpoConfig = {
  name: "Backplane",
  slug: "backplane",
  platforms: ["ios"],
  // `backplane-gpui` is what builds before this one registered; links made for them still open.
  scheme: ["backplane", "backplane-gpui"],
  version: VERSION,
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: BUNDLE_IDENTIFIER,
    buildNumber: BUILD_NUMBER,
    ...(APPLE_TEAM_ID ? { appleTeamId: APPLE_TEAM_ID } : {}),
    infoPlist: {
      UISupportedInterfaceOrientations: [
        "UIInterfaceOrientationPortrait",
        "UIInterfaceOrientationLandscapeLeft",
        "UIInterfaceOrientationLandscapeRight",
      ],
      // The hub is reached over the local network or a tailnet, as plain ws://.
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: true },
      NSLocalNetworkUsageDescription:
        "Backplane connects to your paired Backplane hub on your local network or tailnet.",
      // Built with the iOS 27 SDK, only view controllers can hide or style the status bar.
      UIViewControllerBasedStatusBarAppearance: true,
      NSPhotoLibraryAddUsageDescription:
        "Backplane saves the pictures and videos you choose in a thread to your photo library.",
      // System picture in picture needs background audio to start and survive outside the app.
      UIBackgroundModes: ["audio", "remote-notification"],
      // ProMotion: the board viewer draws at up to 120 Hz.
      CADisableMinimumFrameDurationOnPhone: true,
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  plugins: [
    "expo-asset",
    [
      "expo-font",
      {
        ios: {
          fonts: [
            dmSansFonts.regular,
            dmSansFonts.medium,
            dmSansFonts.bold,
            mesloFonts.regular,
            mesloFonts.bold,
          ],
        },
      },
    ],
    ["expo-secure-store", { faceIDPermission: false }],
    "expo-sqlite",
    [
      "expo-notifications",
      {
        // The hub names this file in its pushes.
        sounds: ["./assets/sounds/backplane_notify.caf"],
        mode: process.env.BACKPLANE_APS_ENVIRONMENT === "production" ? "production" : "development",
      },
    ],
    "expo-web-browser",
    [
      "expo-audio",
      {
        microphonePermission,
        enableBackgroundPlayback: true,
        enableBackgroundRecording: false,
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission:
          "Backplane reads the pairing code your computer shows, and takes photos and videos you attach.",
        microphonePermission,
        barcodeScannerEnabled: true,
      },
    ],
    ["expo-image-picker", { photosPermission: false, microphonePermission }],
    [
      "expo-splash-screen",
      {
        // Welcome starts from this exact frame (WelcomeIntro).
        image: "./assets/splash/mark-light.png",
        imageWidth: 148,
        resizeMode: "contain",
        backgroundColor: "#ffffff",
        dark: { image: "./assets/splash/mark-dark.png", backgroundColor: "#000000" },
      },
    ],
    ["expo-build-properties", { ios: { deploymentTarget: "18.0" } }],
    "./plugins/withIosCocoaPodsUuidCache.cjs",
  ],
  experiments: {
    // Metro only runs babel-plugin-react-compiler when this is set; see src/reactCompilerCoverage.test.ts.
    reactCompiler: true,
  },
};

export default config;
