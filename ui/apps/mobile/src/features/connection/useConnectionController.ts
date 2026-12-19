import type { EnvironmentId } from "@t3tools/contracts";

import { environmentCatalog } from "../../connection/catalog";
import { updateBearerConnection } from "../../connection/onboarding";
import { useWorkspaceEnvironments } from "../../state/workspace";
import { useAtomCommand } from "../../state/use-atom-command";

export function useConnectionController() {
  const connectedEnvironments = useWorkspaceEnvironments();
  const updateBearer = useAtomCommand(updateBearerConnection, { reportFailure: false });
  const removeEnvironmentMutation = useAtomCommand(environmentCatalog.remove, "environment remove");
  const setEnvironmentEnabledMutation = useAtomCommand(
    environmentCatalog.setEnabled,
    "environment toggle",
  );
  const setEnvironmentPinnedMutation = useAtomCommand(
    environmentCatalog.setPinned,
    "environment pin",
  );

  return {
    connectedEnvironments,
    removeEnvironment: (environmentId: EnvironmentId) => removeEnvironmentMutation(environmentId),
    setEnvironmentEnabled: (environmentId: EnvironmentId, enabled: boolean) =>
      setEnvironmentEnabledMutation({ environmentId, enabled }),
    setEnvironmentPinned: (environmentId: EnvironmentId, pinned: boolean) =>
      setEnvironmentPinnedMutation({ environmentId, pinned }),
    updateEnvironment: (environmentId: EnvironmentId, updates: { readonly displayUrl: string }) =>
      updateBearer({ environmentId, httpBaseUrl: updates.displayUrl }),
  };
}
