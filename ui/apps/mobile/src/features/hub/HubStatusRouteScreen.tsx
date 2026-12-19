/** How a hub is, and its restart. It asks over plain HTTP, so it works while the app is offline. */
import type { StaticScreenProps } from "@react-navigation/native";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { fetch } from "expo/fetch";
import { useGT, useLocale, useMessages } from "gt-react-native";
import { useState, useSyncExternalStore } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import * as Dialog from "../../components/ui/Dialog";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { readHubRoutes } from "../../connection/hub-routes";
import { isAppActive } from "../../lib/appState";
import { appAtomRegistry } from "../../state/atom-registry";
import { useSavedEnvironmentLabels } from "../../state/use-remote-environment-registry";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { SettingsSection } from "../settings/components/SettingsSection";
import { HubRescue, hubHttp, type HubAction } from "./rescue";

export function HubStatusRouteScreen({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId }>) {
  return <HubStatus key={route.params.environmentId} environmentId={route.params.environmentId} />;
}

async function routesOf(environmentId: EnvironmentId) {
  const read = await runAtomCommand(appAtomRegistry, readHubRoutes, environmentId, {
    label: readHubRoutes.label,
  });
  return AsyncResult.isSuccess(read) ? read.value : [];
}

function HubStatus({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const name = useSavedEnvironmentLabels().get(environmentId);
  const [rescue] = useState(
    () =>
      new HubRescue(
        hubHttp(environmentId, () => routesOf(environmentId), fetch),
        isAppActive,
      ),
  );
  const { panel, busy, answer, progress } = useSyncExternalStore(rescue.subscribe, rescue.state);
  const said = [answer, progress].filter(Boolean).map((text) => m(text));

  const ask = (action: HubAction) =>
    void Dialog.confirm({
      title: gt`${{ action: m(action.label) }}?`,
      message: action.text,
      confirmText: m(action.label),
      onConfirm: () => void rescue.send(action),
    });

  return (
    <SettingsScreen
      title={gt`Hub status`}
      actions={[
        {
          accessibilityLabel: gt`Refresh`,
          icon: "arrow.clockwise",
          disabled: busy || panel === null,
          onPress: () => void rescue.load(),
        },
      ]}
    >
      <ScreenScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection title={name ?? gt`Hub`}>
          <ListRowLayout
            icon="stethoscope"
            label={panel ? m(panel.text) : gt`Asking the hub…`}
            accessory={panel ? undefined : <AppActivityIndicator size="small" />}
          />
          {panel?.actions.map((action) => (
            <ListActionRow
              key={action.id}
              icon={action.id === "restart" ? "arrow.clockwise" : "arrow.uturn.backward"}
              label={m(action.label)}
              disabled={busy}
              onPress={() => ask(action)}
            />
          ))}
        </SettingsSection>
        {said.length > 0 ? (
          <SettingsSection>
            <ListRowLayout
              label={said[0]!}
              {...(said[1] ? { description: said[1] } : {})}
              accessory={busy ? <AppActivityIndicator size="small" /> : undefined}
            />
          </SettingsSection>
        ) : null}
        {panel && panel.incidents.length > 0 ? (
          <SettingsSection title={gt`What happened`}>
            {panel.incidents.map((incident) => (
              <ListRowLayout
                key={`${incident.at}:${incident.what}`}
                label={incident.what}
                description={[
                  new Date(incident.at).toLocaleString(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                  incident.why,
                  incident.did,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
          </SettingsSection>
        ) : null}
      </ScreenScrollView>
    </SettingsScreen>
  );
}
