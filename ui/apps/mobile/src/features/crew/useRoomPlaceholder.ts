import { roomOfThread } from "@t3tools/backplane/crew";
import { hasEnded } from "@t3tools/backplane/swarm";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";

import { useCrew } from "./useCrew";

/** What a room's message field says; null for a thread, whose field offers more than words. */
export function useRoomPlaceholder(environmentId: EnvironmentId, thread: string): string | null {
  const gt = useGT();
  const room = roomOfThread(thread);
  const crew = useCrew(room === null ? null : environmentId);
  if (room === null) return null;
  const swarm = crew.swarms.find(({ id }) => id === room);
  return swarm && hasEnded(swarm)
    ? gt`This swarm is over. A message is kept, but nobody answers it.`
    : gt`Message everyone here`;
}
