import { useEffect, useState, useSyncExternalStore } from "react";

import { liveHub, watchLiveHub } from "@t3tools/backplane/connection";
import { roomOfThread } from "@t3tools/backplane/crew";
import { hardwareViewsOf, type HardwareSources, type HardwareView } from "@t3tools/backplane/views";

export const useLiveHub = () => useSyncExternalStore(watchLiveHub, liveHub);

const NONE: ReadonlyArray<HardwareView> = [];

/**
 * The hardware views `thread`'s project has files for. `revision` changes when its files may
 * have, such as at a turn's end: an agent can make the first board of a project.
 */
export function useHardwareViews(
  thread: string | null,
  revision: string | number | null,
): ReadonlyArray<HardwareView> {
  const hub = useLiveHub();
  const [found, setFound] = useState<{
    readonly thread: string;
    readonly views: ReadonlyArray<HardwareView>;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub which views the project has when the thread, its files or the connection change
  useEffect(() => {
    if (!hub || thread === null || roomOfThread(thread) !== null) return;
    let current = true;
    void hub.call<{ readonly has?: HardwareSources }>("viewer.rail", { thread }).then(
      ({ has }) => {
        if (current) setFound({ thread, views: hardwareViewsOf(has ?? {}) });
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub, thread, revision]);
  return found !== null && found.thread === thread ? found.views : NONE;
}
