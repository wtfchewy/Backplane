import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as Dialog from "../../components/ui/Dialog";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { askForNotifications, notificationPermissionAtom } from "../notifications/registration";
import { useNavigation } from "@react-navigation/native";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";
import { useSettingsEnvironmentFilter } from "./settings-environment-filter";

export function SettingsNotificationsRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const permission = useAtomValue(notificationPermissionAtom);
  const { availableTargets } = useSettingsEnvironmentFilter();
  const [asking, setAsking] = useState(false);

  const openSystemSettings = (message: string) =>
    Dialog.alert(gt`Notifications`, message, [
      { text: gt`Cancel`, style: "cancel" },
      { text: gt`Open Settings`, onPress: () => void Linking.openSettings() },
    ]);

  const change = async (on: boolean) => {
    if (!on) {
      openSystemSettings(gt`Turn off notifications for Backplane in the phone’s Settings.`);
      return;
    }
    if (permission === "refused") {
      openSystemSettings(
        gt`Notifications were refused for Backplane. Allow them in the phone’s Settings.`,
      );
      return;
    }
    setAsking(true);
    try {
      await askForNotifications();
    } catch (cause) {
      Dialog.alert(
        gt`Could not turn on notifications`,
        cause instanceof Error ? cause.message : String(cause),
      );
    }
    setAsking(false);
  };

  return (
    <SettingsScreen title={gt`Notifications`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection
          footer={gt`Your hubs send this device an alert when an agent needs you or has something for you.`}
        >
          <SettingsSwitchRow
            icon="bell.badge"
            label={gt`Notifications on this device`}
            disabled={asking || permission === "checking"}
            value={permission === "allowed"}
            onValueChange={(on) => void change(on)}
          />
        </SettingsSection>
        {availableTargets.length > 0 ? (
          <SettingsSection title={gt`What each hub sends`}>
            {availableTargets.map(({ environmentId, label }) => (
              <SettingsRow
                key={environmentId}
                icon="desktopcomputer"
                label={label}
                onPress={() =>
                  navigation.navigate("SettingsHubPage", { environmentId, page: "notifications" })
                }
              />
            ))}
          </SettingsSection>
        ) : null}
      </ScrollView>
    </SettingsScreen>
  );
}
