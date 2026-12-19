/** What a thread changed in a hardware project's design, which the project's own folder holds. */
import { useEffect, useState } from "react";

import type { HubConnection } from "@t3tools/backplane/hub";
import { useLiveHub } from "./useHardwareViews";

export interface DesignChange {
  readonly path: string;
  readonly how: "added" | "changed" | "removed";
}

const NONE: ReadonlyArray<DesignChange> = [];

/** KiCad keeps the window's own layout in a `.kicad_prl`; nobody designed that. */
export const designChangesIn = (files: ReadonlyArray<DesignChange>): ReadonlyArray<DesignChange> =>
  files.filter(({ path }) => !path.endsWith(".kicad_prl"));

const read = (hub: HubConnection, thread: string) =>
  hub
    .call<{ readonly files?: ReadonlyArray<DesignChange> }>("viewer.designs", { thread })
    .then(({ files }) => designChangesIn(files ?? NONE));

/** The latest first, and read again whenever the hub saves the thread's design. */
export function useDesignChanges(thread: string | null): ReadonlyArray<DesignChange> {
  const hub = useLiveHub();
  const [held, setHeld] = useState<{
    readonly thread: string;
    readonly files: ReadonlyArray<DesignChange>;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the hub's answer again when it says the design was saved
  useEffect(() => {
    if (!hub || thread === null) return;
    let current = true;
    const refresh = () =>
      void read(hub, thread).then(
        (files) => {
          if (current) setHeld({ thread, files });
        },
        () => undefined,
      );
    refresh();
    const stop = hub.onPush((push) => {
      if (push.k === "designs" && push.thread === thread) refresh();
    });
    return () => {
      current = false;
      stop();
    };
  }, [hub, thread]);
  return held !== null && held.thread === thread ? held.files : NONE;
}

/** How many files changed in all; a design file can be in the thread's own diff as well. */
export const changedCount = (
  files: ReadonlyArray<{ readonly path: string }>,
  designs: ReadonlyArray<DesignChange>,
): number => new Set([...files, ...designs].map(({ path }) => path)).size;
