import { designOf, type DesignState } from "@t3tools/backplane/hardware/design";
import type { HubConnection } from "@t3tools/backplane/hub";
import { useSyncExternalStore } from "react";

const NONE: DesignState = { project: "", panels: {}, error: null };
const readNone = () => NONE;
const watchNone = () => () => undefined;

/** The thread's KiCad project as the hub follows it. */
export function useDesign(hub: HubConnection, thread: string): DesignState {
  const design = hub.has("mgmt") ? designOf(hub, thread) : null;
  return useSyncExternalStore(design?.subscribe ?? watchNone, design?.snapshot ?? readNone);
}
