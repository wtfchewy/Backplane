import { useGT } from "gt-react";
import { useSyncExternalStore } from "react";

import { currentCrew, roomOfThread, watchCrew } from "@t3tools/backplane/crew";
import { hasEnded } from "@t3tools/backplane/swarm";

/** What a room's message field says; null for a thread, whose field offers more than words. */
export function useRoomPlaceholder(thread: string | null): string | null {
  const gt = useGT();
  const crew = useSyncExternalStore(watchCrew, currentCrew);
  const room = roomOfThread(thread);
  if (room === null) return null;
  const swarm = crew.swarms.find(({ id }) => id === room);
  return swarm && hasEnded(swarm)
    ? gt`This swarm is over. A message is kept, but nobody answers it.`
    : gt`Message everyone here`;
}
