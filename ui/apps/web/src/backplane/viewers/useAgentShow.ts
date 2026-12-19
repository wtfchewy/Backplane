import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { showOf } from "@t3tools/backplane/hardware/agentShow";
import { openShow } from "./agentShow";
import { useLiveHub } from "./useHardwareViews";

/** Opens what an agent shows, while its thread is the one on screen. */
export function useAgentShow(ref: ScopedThreadRef | null): void {
  const hub = useLiveHub();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens to the hub's pushes about the thread on screen
  useEffect(() => {
    if (!hub || ref === null) return;
    return hub.onPush((push) => {
      const show = showOf(push);
      if (show?.thread === ref.threadId) void openShow(hub, ref, show);
    });
  }, [hub, ref]);
}
