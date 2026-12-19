import { useEffect, useEffectEvent } from "react";

import { usePrimaryEnvironmentId } from "~/state/environments";
import { useOpenHubLink } from "./links";
import { useLiveHub } from "./viewers/useHardwareViews";

/**
 * Follows the links the desktop app hands over: the tray's threads, and another app's. Tells that
 * app when the tray quits Backplane.
 */
export function DesktopLinks() {
  const environmentId = usePrimaryEnvironmentId();
  const hub = useLiveHub();
  const ready = hub !== undefined && environmentId !== null;
  const open = useEffectEvent(useOpenHubLink(environmentId, null));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Subscribes to the desktop app, which holds its links until the hub can answer for them.
  useEffect(
    () => (ready ? window.desktopBridge?.onOpenLink((link) => open(link)) : undefined),
    [ready],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Subscribes to the hub's last word before it stops.
  useEffect(
    () =>
      hub?.onNotice((frame) => {
        if (frame.t === "tray.quit") void window.desktopBridge?.quitWithHub();
      }),
    [hub],
  );
  return null;
}
