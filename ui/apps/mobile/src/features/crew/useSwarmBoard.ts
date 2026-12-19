import { roomOfThread } from "@t3tools/backplane/crew";
import { readSwarm, type SwarmBoard } from "@t3tools/backplane/swarm";
import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useEffect, useState } from "react";

import { useHub } from "../settings/hub/useHub";

/** The swarm a thread stands for, read again whenever the hub says it moved; null for any other. */
export function useSwarmBoard(environmentId: EnvironmentId, thread: string | null) {
  const hub = useHub(environmentId);
  const room = roomOfThread(thread);
  const [held, setHeld] = useState<SwarmBoard | null>(null);
  const read = useCallback(() => {
    if (!hub || room === null) return;
    void readSwarm(hub, room).then(setHeld, () => undefined);
  }, [hub, room]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the swarm from the hub when it is opened and when the hub says it moved
  useEffect(() => {
    read();
    return hub?.onPush((push) => {
      if (push.k === "swarm" && push.room === room) read();
    });
  }, [hub, read, room]);
  return { board: held?.room.id === room ? held : null, read };
}
