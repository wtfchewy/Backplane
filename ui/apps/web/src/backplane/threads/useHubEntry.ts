import { useCallback, useSyncExternalStore } from "react";

import { liveHubStore } from "@t3tools/backplane/connection";
import type { HubEntry } from "@t3tools/backplane/hub";
import { useLiveHub } from "../viewers/useHardwareViews";

/** A message of an open thread as the hub keeps it. The hub sends it again when it changes. */
export function useHubEntry(thread: string, message: string): HubEntry | undefined {
  const hub = useLiveHub();
  const subscribe = useCallback(
    (changed: () => void) => hub?.onPush(changed) ?? (() => undefined),
    [hub],
  );
  const read = () => liveHubStore()?.openThread(thread)?.entry(message);
  return useSyncExternalStore(subscribe, read);
}
