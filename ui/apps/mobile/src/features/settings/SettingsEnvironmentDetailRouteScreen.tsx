import { useAtomValue } from "@effect/atom-react";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { serverEnvironment } from "../../state/server";
import { useRemoteConnections } from "../../state/use-remote-environment-registry";
import { ConnectionEnvironmentRow } from "../connection/ConnectionEnvironmentRow";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";
import { hubPageRows } from "./hub/hubPages";
import { useHubSettingsMenu } from "./hub/useHub";

export function SettingsEnvironmentDetailRouteScreen({
  route,
}: StaticScreenProps<{
  readonly environmentId: EnvironmentId;
}>) {
  return <HubDetail key={route.params.environmentId} environmentId={route.params.environmentId} />;
}

function HubDetail({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const connections = useRemoteConnections();
  const hub = connections.connectedEnvironments.find(
    (entry) => entry.environmentId === environmentId,
  );
  const version = useAtomValue(serverEnvironment.configValueAtom(environmentId))?.environment
    .serverVersion;
  const pages = hubPageRows(environmentId, useHubSettingsMenu(environmentId));
  const [expanded, setExpanded] = useState(false);
  const connected = hub?.isEnabled === true && hub.connectionState === "connected";

  return (
    <SettingsScreen title={hub?.environmentLabel ?? gt`Hub`}>
      <ScreenScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        {!hub ? (
          <Text className="text-base text-foreground-muted">
            <T>This hub is no longer paired with this device.</T>
          </Text>
        ) : (
          <>
            <SettingsSection title={gt`Connection`}>
              <ConnectionEnvironmentRow
                environment={hub}
                expanded={expanded}
                onToggle={() => setExpanded((value) => !value)}
                onReconnect={connections.onReconnectEnvironment}
                onRemove={connections.onRemoveEnvironmentPress}
                onSetEnabled={connections.onSetEnvironmentEnabled}
                onSetPinned={connections.onSetEnvironmentPinned}
                onUpdate={connections.onUpdateEnvironment}
              />
              <SettingsSwitchRow
                icon="pin"
                label={gt({ context: "verb, keep the hub at the top" })`Pin`}
                subtitle={gt`Pinned hubs come first where you choose one.`}
                value={hub.isPinned}
                onValueChange={(pinned) =>
                  void connections.onSetEnvironmentPinned(environmentId, pinned)
                }
              />
              {version ? <ListRowLayout icon="tag" label={gt`Version`} detail={version} /> : null}
              <SettingsRow
                icon="stethoscope"
                label={gt`Hub status`}
                onPress={() => navigation.navigate("SettingsHubStatus", { environmentId })}
              />
            </SettingsSection>
            {connected && pages.length > 0 ? (
              <SettingsSection title={gt`Settings on this hub`}>
                {pages.map(({ id, icon, label, page }) => (
                  <SettingsRow
                    key={id}
                    icon={icon}
                    label={label}
                    onPress={() => navigation.navigate("SettingsHubPage", { environmentId, page })}
                  />
                ))}
              </SettingsSection>
            ) : connected ? null : (
              <Text className="px-2 text-sm text-foreground-muted">
                <T>Its settings show when it is connected.</T>
              </Text>
            )}
          </>
        )}
      </ScreenScrollView>
    </SettingsScreen>
  );
}
