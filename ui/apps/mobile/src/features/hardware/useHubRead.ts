import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useEffect, useState } from "react";

import { useHub } from "../settings/hub/useHub";

/** A turn writes many entries; a page is read once after a burst of them. */
const SETTLE_MS = 350;

/** What the hub says about a thread, read again when the hub says the thread moved. */
export function useHubRead<T>(environmentId: EnvironmentId, method: string, thread: string | null) {
  const hub = useHub(environmentId);
  const [held, setHeld] = useState<{ readonly thread: string; readonly value: T } | null>(null);
  const [asked, setAsked] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads from the hub when the thread, its pushes or the connection change
  useEffect(() => {
    if (!hub || thread === null) return;
    let current = true;
    let due: ReturnType<typeof setTimeout> | undefined;
    const read = () =>
      void hub.call<T>(method, { thread }).then(
        (value) => {
          if (current) setHeld({ thread, value });
        },
        () => undefined,
      );
    read();
    const stop = hub.onPush((push) => {
      if (push.thread !== thread) return;
      clearTimeout(due);
      due = setTimeout(read, SETTLE_MS);
    });
    return () => {
      current = false;
      clearTimeout(due);
      stop();
    };
  }, [hub, method, thread, asked]);
  const refresh = useCallback(() => setAsked((count) => count + 1), []);
  return { value: held !== null && held.thread === thread ? held.value : null, refresh };
}
