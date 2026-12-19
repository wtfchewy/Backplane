import { liveHub, watchLiveHub } from "@t3tools/backplane/connection";
import { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useSyncExternalStore } from "react";

import { isAppActive } from "../../lib/appState";
import { HubSays, type HubSaid } from "./said";

const speakers = new Map<EnvironmentId, HubSays>();
let said: ReadonlyMap<EnvironmentId, HubSaid> = new Map();

export function speakerOf(environmentId: EnvironmentId): HubSays {
  let speaker = speakers.get(environmentId);
  if (!speaker) {
    speaker = new HubSays(isAppActive);
    speakers.set(environmentId, speaker);
  }
  return speaker;
}

/** What each of these hubs has to say. A restart it announced stays here while it is away. */
export function useHubsSaid(
  environmentIds: ReadonlyArray<EnvironmentId>,
): ReadonlyMap<EnvironmentId, HubSaid> {
  const wanted = environmentIds.join("\n");
  const watch = useCallback(
    (changed: () => void) => {
      const ids = wanted
        .split("\n")
        .filter(Boolean)
        .map((id) => EnvironmentId.make(id));
      const follow = () => {
        for (const id of ids) {
          const hub = liveHub(id);
          if (hub) speakerOf(id).attach(hub);
        }
      };
      const read = (id: EnvironmentId) => {
        const now = speakerOf(id).said();
        if (said.get(id) === now) return;
        said = new Map(said).set(id, now);
        changed();
      };
      const stops = ids.map((id) => speakerOf(id).subscribe(() => read(id)));
      stops.push(watchLiveHub(follow));
      ids.forEach(read);
      follow();
      return () => stops.forEach((stop) => stop());
    },
    [wanted],
  );
  return useSyncExternalStore(watch, () => said);
}
