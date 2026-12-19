import { useNavigation } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react-native";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { useUniwindTheme } from "../../lib/useUniwindTheme";
import { useRemoteConnections } from "../../state/use-remote-environment-registry";
import { LocalEnvironmentList } from "../connection/LocalEnvironmentList";
import { SettingsScreen } from "./components/SettingsScreen";

export function SettingsEnvironmentsRouteScreen() {
  const gt = useGT();
  const {
    connectedEnvironments,
    onReconnectEnvironment,
    onRemoveEnvironmentPress,
    onSetEnvironmentEnabled,
    onSetEnvironmentPinned,
    onUpdateEnvironment,
  } = useRemoteConnections();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const headerIconColor = useUniwindTheme()["--color-icon"];
  const pinned = connectedEnvironments.filter((environment) => environment.isPinned);
  const others = connectedEnvironments.filter((environment) => !environment.isPinned);
  const list = (environments: typeof connectedEnvironments) => (
    <LocalEnvironmentList
      environments={environments}
      expandedId={null}
      onToggle={(environmentId: EnvironmentId) =>
        navigation.navigate("SettingsEnvironmentDetail", { environmentId })
      }
      opensDetails
      onReconnect={onReconnectEnvironment}
      onRemove={onRemoveEnvironmentPress}
      onSetEnabled={onSetEnvironmentEnabled}
      onSetPinned={onSetEnvironmentPinned}
      onUpdate={onUpdateEnvironment}
    />
  );

  return (
    <SettingsScreen
      title={gt`Hubs`}
      actions={[
        {
          accessibilityLabel: gt`Pair a hub`,
          icon: "plus",
          tintColor: headerIconColor,
          onPress: () => navigation.navigate("SettingsEnvironmentNew"),
        },
      ]}
    >
      <ScrollView
        alwaysBounceVertical
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        {pinned.length > 0 ? (
          <View collapsable={false} className="mb-5 gap-3">
            <Text className="px-1 text-sm font-t3-bold uppercase text-foreground-muted">
              <T context="section heading for pinned hubs">Pinned</T>
            </Text>
            {list(pinned)}
          </View>
        ) : null}
        {others.length > 0 || pinned.length === 0 ? (
          <View collapsable={false} className="gap-3">
            {pinned.length > 0 ? (
              <Text className="px-1 text-sm font-t3-bold uppercase text-foreground-muted">
                <T context="section heading for other hubs">Other hubs</T>
              </Text>
            ) : null}
            {list(others)}
          </View>
        ) : null}
      </ScrollView>
    </SettingsScreen>
  );
}
