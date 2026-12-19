import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { StackActions, useIsFocused, useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { T, useGT, useMessages } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { invitationFromCode, readInvitation, type Invitation } from "../../backplane/pairing";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput, type AppTextInputProps } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { FrostedCutout } from "../../components/ui/FrostedCutout";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { pairHub } from "../../connection/onboarding";
import { cn } from "../../lib/cn";
import { useUniwindTheme } from "../../lib/useUniwindTheme";
import { useAtomCommand } from "../../state/use-atom-command";
import { workspaceHasColumns } from "../layout/workspace/workspace-selection-store";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { leaveSettingsPage } from "../settings/settings-navigation";

type ConnectionsNewRouteParams = {
  /** The pairing link inside the `backplane://pair?url=` link that opened the app. */
  readonly url?: string;
};

export function ConnectionsNewRouteScreen({
  route,
}: StaticScreenProps<ConnectionsNewRouteParams | undefined>) {
  const link = route.params?.url ?? "";
  // A new link replaces whatever the form held.
  return <PairingForm key={link} link={link} />;
}

function PairingForm({ link }: { readonly link: string }) {
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const pairWith = useAtomCommand(pairHub, { reportFailure: false });
  const [linked, setLinked] = useState(() => readInvitation(link));
  const [address, setAddress] = useState(() => linked?.routes[0] ?? "");
  const [code, setCode] = useState("");
  const [pairing, setPairing] = useState(false);
  const [failure, setFailure] = useState<string | null>(() =>
    link !== "" && linked === null ? gt`That is not a Backplane pairing link.` : null,
  );
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const screenFocused = useIsFocused();
  const mountedRef = useRef(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records unmount so a pairing that settles after this form is gone does not update or navigate
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [scannerLocked, setScannerLocked] = useState(false);
  // The camera parks after a good scan; a link needs none.
  const [scannerPaused, setScannerPaused] = useState(linked !== null);
  const cameraActive = cameraPermission?.granted === true && screenFocused && !scannerPaused;
  const headerIconColor = useUniwindTheme()["--color-icon"];
  const pairDisabled =
    pairing || (linked === null && (address.trim() === "" || code.trim() === ""));

  const start = async (invitation: Invitation) => {
    setFailure(null);
    setPairing(true);
    const result = await pairWith(invitation);
    if (!mountedRef.current) return;
    setPairing(false);
    const paired = AsyncResult.isSuccess(result);
    if (!paired) {
      setFailure(errorDisplayMessage(Cause.squash(result.cause), m) ?? gt`Pairing did not finish.`);
    }
    if (!navigation.isFocused()) return;
    void Haptics.notificationAsync(
      paired ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    );
    if (!paired) return;
    // Replacing with Home would nest it inside any sheet below; return to the opener.
    if (!navigation.canGoBack()) {
      navigation.dispatch(StackActions.replace("Home"));
    } else {
      leaveSettingsPage(navigation, workspaceHasColumns(), "SettingsEnvironments");
    }
  };

  const handleSubmit = () => {
    const invitation = linked ?? invitationFromCode(address, code);
    if (invitation === null) {
      setFailure(gt`Check the address and the eight-character code.`);
      return;
    }
    void start(invitation);
  };

  const handleAddressChange = (value: string) => {
    const pasted = readInvitation(value);
    setLinked(pasted);
    setAddress(pasted?.routes[0] ?? value);
    setFailure(null);
  };

  const handleCodeChange = (value: string) => {
    setLinked(null);
    setCode(value);
    setFailure(null);
  };

  const handleScanPress = async () => {
    const permission = await requestCameraPermission();
    if (permission.granted) {
      setScannerPaused(false);
      return;
    }
    if (permission.canAskAgain) return;
    Dialog.alert(
      gt`Camera access needed`,
      gt`Camera access was denied for this app. Open Settings to enable it.`,
      [
        { text: gt`Cancel`, style: "cancel" },
        { text: gt`Open Settings`, onPress: () => void Linking.openSettings() },
      ],
    );
  };

  const handleQrScan = ({ data }: { readonly data: string }) => {
    if (scannerLocked || pairing) return;
    setScannerLocked(true);
    const invitation = readInvitation(data);
    if (invitation === null) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Dialog.alert(gt`Invalid QR code`, gt`That is not a Backplane pairing code.`);
      setTimeout(() => setScannerLocked(false), 600);
      return;
    }
    setLinked(invitation);
    setAddress(invitation.routes[0] ?? "");
    setScannerPaused(true);
    setScannerLocked(false);
    // Whoever scans the code is holding it in front of the hub; a link still asks first.
    void start(invitation);
  };

  return (
    <SettingsScreen
      title={gt`Pair a hub`}
      actions={[
        {
          accessibilityLabel: pairing ? gt`Pairing` : gt`Pair`,
          loading: pairing,
          icon: "checkmark",
          tintColor: headerIconColor,
          disabled: pairDisabled,
          onPress: handleSubmit,
        },
      ]}
    >
      <ScrollView
        nestedScrollEnabled
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: Math.max(insets.bottom, 18) + 18,
        }}
      >
        <View collapsable={false} className="gap-6.5">
          <PairingScanCard
            cameraActive={cameraActive}
            onScan={handleQrScan}
            onScanPress={() => void handleScanPress()}
          />

          <View collapsable={false} className="gap-2">
            <Text className="px-4 text-sm font-t3-medium text-foreground-muted">
              {linked ? gt`Pair with this hub` : gt`Or enter the address and code`}
            </Text>
            <View
              collapsable={false}
              className={cn(
                "overflow-hidden rounded-[26px] border-continuous border bg-grouped-card",
                failure ? "border-danger-foreground" : "border-transparent",
              )}
            >
              <PairingInputRow
                label={gt`Address`}
                keyboardType="url"
                placeholder="192.168.1.100:3787"
                value={address}
                onChangeText={handleAddressChange}
              />
              {linked ? null : (
                <>
                  <View className="ml-4 border-t border-border-subtle" />
                  <PairingInputRow
                    label={gt({ context: "pairing code field" })`Code`}
                    autoCapitalize="characters"
                    placeholder={gt`Pairing code`}
                    returnKeyType="go"
                    value={code}
                    onChangeText={handleCodeChange}
                    onSubmitEditing={() => {
                      if (!pairDisabled) handleSubmit();
                    }}
                  />
                </>
              )}
            </View>
            <Text
              accessibilityLiveRegion="polite"
              className={cn(
                "px-4 text-sm leading-normal",
                failure ? "text-danger-foreground" : "text-foreground-muted",
              )}
            >
              {failure ??
                gt`The phone talks to the hub directly, over your network or tailnet. Your projects and agent accounts stay on that computer.`}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SettingsScreen>
  );
}

const SCAN_CARD_HEIGHT = 250;
const SCAN_RETICLE_SIZE = 150;
const SCAN_RETICLE_TOP = 36;
const SCAN_RETICLE_RADIUS = 28;

function PairingScanCard(props: {
  readonly cameraActive: boolean;
  readonly onScan: (result: { readonly data: string }) => void;
  readonly onScanPress: () => void;
}) {
  const gt = useGT();
  const light = useAppearancePreferences().themeAppearance === "light";
  const { width } = useWindowDimensions();
  const hint = gt`In Backplane on your computer, open Settings, Devices.`;
  return (
    <Pressable
      accessibilityRole={props.cameraActive ? undefined : "button"}
      accessibilityLabel={props.cameraActive ? undefined : gt`Scan QR code`}
      disabled={props.cameraActive}
      onPress={props.onScanPress}
      className={cn(
        "overflow-hidden rounded-[26px] border-continuous",
        light ? "bg-white" : "bg-black",
      )}
      style={{ height: SCAN_CARD_HEIGHT }}
    >
      {/* Its percentages are measured once, so a fold or a turn needs a new one. */}
      <Svg
        key={width}
        accessibilityElementsHidden
        height="100%"
        style={StyleSheet.absoluteFill}
        width="100%"
      >
        <Defs>
          <RadialGradient id="pairing-scan-backdrop" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={light ? "#f4f4f5" : "#2e2e2e"} />
            <Stop offset="100%" stopColor={light ? "#d9d9dc" : "#0e0e0e"} />
          </RadialGradient>
        </Defs>
        <Rect fill="url(#pairing-scan-backdrop)" height="100%" width="100%" />
      </Svg>

      {props.cameraActive ? (
        <>
          <CameraView
            active
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={props.onScan}
            style={StyleSheet.absoluteFill}
          />
          <FrostedCutout
            cutoutTop={SCAN_RETICLE_TOP}
            cutoutWidth={SCAN_RETICLE_SIZE}
            cutoutHeight={SCAN_RETICLE_SIZE}
            cutoutRadius={SCAN_RETICLE_RADIUS}
            appearance={light ? "light" : "dark"}
          />
        </>
      ) : null}

      <View
        pointerEvents="none"
        className="absolute inset-x-0 items-center gap-3.5"
        style={{ top: SCAN_RETICLE_TOP }}
      >
        <View
          className={cn(
            "items-center justify-center gap-2 border-continuous border-[3px]",
            light ? "border-black/70" : "border-white/80",
          )}
          style={{
            borderRadius: SCAN_RETICLE_RADIUS,
            height: SCAN_RETICLE_SIZE,
            width: SCAN_RETICLE_SIZE,
          }}
        >
          {props.cameraActive ? null : (
            <>
              <SymbolView
                name="qrcode.viewfinder"
                size={44}
                tintColorClassName={light ? "accent-black/60" : "accent-white/70"}
                type="monochrome"
                weight="light"
              />
              <Text
                className={cn("font-t3-medium text-sm", light ? "text-black/70" : "text-white/80")}
              >
                <T>Tap to scan</T>
              </Text>
            </>
          )}
        </View>
        <Text className={cn("px-6 text-center text-sm", light ? "text-black/70" : "text-white/80")}>
          {hint}
        </Text>
      </View>
    </Pressable>
  );
}

function PairingInputRow({
  label,
  ...inputProps
}: Omit<AppTextInputProps, "accessibilityLabel" | "className"> & {
  readonly label: string;
}) {
  return (
    <View collapsable={false} className="min-h-[48px] flex-row items-center gap-3 px-4">
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="w-20 text-base leading-[23px] text-foreground-muted"
      >
        {label}
      </Text>
      <AppTextInput
        autoCapitalize="none"
        {...inputProps}
        accessibilityLabel={label}
        autoCorrect={false}
        lineBreakModeIOS="middle"
        textAlignVertical="center"
        className="min-h-[48px] flex-1 self-stretch rounded-none border-0 bg-transparent p-0 text-base leading-[23px]"
      />
    </View>
  );
}
