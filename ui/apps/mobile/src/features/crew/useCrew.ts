import { currentCrew, NO_CREW, watchCrew, type Crew } from "@t3tools/backplane/crew";
import { liveHub, watchLiveHub } from "@t3tools/backplane/connection";
import type { EnvironmentId } from "@t3tools/contracts";
import { useState, useSyncExternalStore } from "react";

import { useRemoteConnectionStatus } from "../../state/use-remote-environment-registry";

/** The bots, rooms and swarms of one paired hub. */
export const useCrew = (environmentId: EnvironmentId | null): Crew =>
  useSyncExternalStore(watchCrew, () =>
    environmentId === null ? NO_CREW : currentCrew(environmentId),
  );

export interface HubChoice {
  readonly environmentId: EnvironmentId;
  readonly label: string;
}

/** The hubs that answer now, and the one a form makes its thing on. */
export function useHubChoice(wanted: EnvironmentId | null) {
  const { connectedEnvironments } = useRemoteConnectionStatus();
  const live = useSyncExternalStore(watchLiveHub, () =>
    connectedEnvironments
      .map(({ environmentId }) => environmentId)
      .filter((id) => liveHub(id))
      .join("\n"),
  );
  const ids = new Set<string>(live.split("\n"));
  const hubs: ReadonlyArray<HubChoice> = connectedEnvironments
    .filter(({ environmentId }) => ids.has(environmentId))
    .map(({ environmentId, environmentLabel }) => ({ environmentId, label: environmentLabel }));
  const [picked, setPicked] = useState(wanted);
  const chosen = hubs.find(({ environmentId }) => environmentId === picked) ?? hubs[0] ?? null;
  return { hubs, chosen, choose: setPicked };
}
