import { useCallback, useEffect, useState } from "react";

import { useLiveHub } from "../viewers/useHardwareViews";
import { roomOfThread } from "@t3tools/backplane/crew";
import { readSwarm, type SwarmBoard } from "@t3tools/backplane/swarm";

/** The swarm a thread stands for, read again whenever the hub says it moved; null for any other. */
export function useSwarmBoard(thread: string | null) {
  const hub = useLiveHub();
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
