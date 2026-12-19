import { useCallback, useMemo, useSyncExternalStore } from "react";

import { liveHub, watchLiveHub } from "@t3tools/backplane/connection";
import type { HubConnection } from "@t3tools/backplane/hub";
import { EMPTY_SETTINGS, HubSettingsSession, type HubPress } from "@t3tools/backplane/settingsPage";

// Not handed over bare: a store's getter is called with no arguments, this one takes an environment.
const currentHub = () => liveHub();

export const useHubConnection = (): HubConnection | undefined =>
  useSyncExternalStore(watchLiveHub, currentHub);

const isVisible = () => document.visibilityState === "visible";
const unwatched = () => () => undefined;
const empty = () => EMPTY_SETTINGS;

/** One page of the hub's settings, kept current while it is open. */
export function useHubSettings(page: string) {
  const hub = useHubConnection();
  const session = useMemo(() => hub && new HubSettingsSession(hub, page, isVisible), [hub, page]);
  const state = useSyncExternalStore(session?.subscribe ?? unwatched, session?.state ?? empty);
  const press = useCallback(
    (asked: HubPress): Promise<boolean> => session?.press(asked) ?? Promise.resolve(false),
    [session],
  );
  return { ...state, connected: hub !== undefined, press };
}
