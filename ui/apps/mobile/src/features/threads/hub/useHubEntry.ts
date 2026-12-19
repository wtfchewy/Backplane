import { liveHubStore } from "@t3tools/backplane/connection";
import type { HubEntry } from "@t3tools/backplane/hub";
import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useSyncExternalStore } from "react";

import { useHub } from "../../settings/hub/useHub";

/** Reads something the hub's connection holds, again at each of its pushes. */
export function useHeld<T>(environmentId: EnvironmentId, read: () => T): T {
  const hub = useHub(environmentId);
  const subscribe = useCallback(
    (changed: () => void) => hub?.onPush(changed) ?? (() => undefined),
    [hub],
  );
  return useSyncExternalStore(subscribe, read);
}

/** A message of an open thread as the hub keeps it. The hub sends it again when it changes. */
export const useHubEntry = (
  environmentId: EnvironmentId,
  thread: string,
  message: string,
): HubEntry | undefined =>
  useHeld(environmentId, () => liveHubStore(environmentId)?.openThread(thread)?.entry(message));
