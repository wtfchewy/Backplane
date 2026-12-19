import { useNavigation } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import type { HubProviderNotice } from "@t3tools/backplane/hub";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useCallback, useSyncExternalStore } from "react";

import { openSettings } from "../settings/settings-navigation";
import { useHub } from "../settings/hub/useHub";
import { ComposerCard } from "../threads/hub/ComposerCard";

// Read through a function of its own: the React Compiler would keep a closure over an earlier hub.
const readNotice = (environmentId: EnvironmentId): HubProviderNotice | null =>
  liveHub(environmentId)?.providerNotice ?? null;

/** Over the composer while the hub has no agent to send to, with the way to connect one. */
export function NoAgentNotice({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const navigation = useNavigation();
  const hub = useHub(environmentId);
  const notice = useSyncExternalStore(
    useCallback((changed) => hub?.onProviderNotice(changed) ?? (() => undefined), [hub]),
    () => readNotice(environmentId),
  );
  if (!notice) return null;
  return (
    <ComposerCard
      icon="powerplug"
      title={notice.head}
      description={notice.text}
      buttons={[
        {
          label: gt`Connect an agent`,
          primary: true,
          onPress: () =>
            openSettings(navigation, "SettingsHubPage", { environmentId, page: "accounts" }),
        },
      ]}
    />
  );
}
