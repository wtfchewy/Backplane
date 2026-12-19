import { useSyncExternalStore } from "react";

import { useLiveHub } from "../viewers/useHardwareViews";
import { designOf, type DesignState } from "@t3tools/backplane/hardware/design";

const NONE: DesignState = { project: "", panels: {}, error: null };
const readNone = () => NONE;
const watchNone = () => () => undefined;

/** The thread's KiCad project as the hub follows it, or nothing when `thread` is null. */
export function useDesign(thread: string | null): DesignState {
  const hub = useLiveHub();
  const design = hub?.has("mgmt") && thread !== null ? designOf(hub, thread) : null;
  return useSyncExternalStore(design?.subscribe ?? watchNone, design?.snapshot ?? readNone);
}
