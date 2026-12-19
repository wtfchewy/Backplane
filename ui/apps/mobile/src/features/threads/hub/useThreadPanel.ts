import { hasPanels, watchThreadPanel } from "@t3tools/backplane/threadPanels";
import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useEffect, useState } from "react";

import { useHub } from "../../settings/hub/useHub";

/**
 * What the hub shows about a thread, read again whenever the hub says the thread moved.
 * Null until the first answer, for a thread that is not on the hub yet and for a room.
 */
export function useThreadPanel<T>(
  method: string,
  environmentId: EnvironmentId,
  thread: string | null,
  /** More of the request. Keep one object per use (a module constant). */
  extra?: Readonly<Record<string, unknown>>,
) {
  const hub = useHub(environmentId);
  const [held, setHeld] = useState<{ readonly thread: string; readonly value: T } | null>(null);
  const [asked, setAsked] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the panel from the hub when the thread, its pushes or the connection change
  useEffect(() => {
    if (!hub || !hasPanels(thread)) return;
    return watchThreadPanel<T>(hub, method, thread, extra, (value) => setHeld({ thread, value }));
  }, [hub, method, thread, extra, asked]);
  const refresh = useCallback(() => setAsked((count) => count + 1), []);
  return { hub, value: held !== null && held.thread === thread ? held.value : null, refresh };
}
