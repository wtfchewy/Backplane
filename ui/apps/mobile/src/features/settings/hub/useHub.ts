import { EnvironmentId } from "@t3tools/contracts";
import { liveHub, watchLiveHub } from "@t3tools/backplane/connection";
import type { HubConnection } from "@t3tools/backplane/hub";
import { EMPTY_SETTINGS, HubSettingsSession, type HubPress } from "@t3tools/backplane/settingsPage";
import type { HubSettingsMenuPage } from "@t3tools/backplane/settingsRows";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";

export function useHub(environmentId: EnvironmentId): HubConnection | undefined {
  return useSyncExternalStore(watchLiveHub, () => liveHub(environmentId));
}

const isVisible = () => AppState.currentState === "active";
const unwatched = () => () => undefined;
const empty = () => EMPTY_SETTINGS;

/** One page of a hub's settings, kept current while it is open. */
export function useHubSettings(environmentId: EnvironmentId, page: string) {
  const hub = useHub(environmentId);
  const session = useMemo(() => hub && new HubSettingsSession(hub, page, isVisible), [hub, page]);
  const state = useSyncExternalStore(session?.subscribe ?? unwatched, session?.state ?? empty);
  const press = useCallback(
    (asked: HubPress): Promise<boolean> => session?.press(asked) ?? Promise.resolve(false),
    [session],
  );
  return { ...state, connected: hub !== undefined, press };
}

type Menu = ReadonlyArray<HubSettingsMenuPage>;
let menus: ReadonlyMap<EnvironmentId, Menu> = new Map();
const menuListeners = new Set<() => void>();
const watchMenus = (listener: () => void) => {
  menuListeners.add(listener);
  return () => menuListeners.delete(listener);
};

async function readMenu(environmentId: EnvironmentId, hub: HubConnection): Promise<void> {
  const { pages } = await hub.call<{ readonly pages: Menu }>("settings.view");
  menus = new Map(menus).set(environmentId, pages);
  for (const listener of menuListeners) listener();
}

/** The settings pages each hub has, in its order. The last answer shows while it is asked again. */
export function useHubSettingsMenus(
  environmentIds: ReadonlyArray<EnvironmentId>,
): ReadonlyMap<EnvironmentId, Menu> {
  const wanted = environmentIds.join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads each hub's menu when it connects
  useEffect(() => {
    const asked = new Set<HubConnection>();
    const ask = () => {
      for (const id of wanted.split("\n").filter(Boolean)) {
        const environmentId = EnvironmentId.make(id);
        const hub = liveHub(environmentId);
        if (!hub || asked.has(hub)) continue;
        asked.add(hub);
        readMenu(environmentId, hub).catch(() => undefined);
      }
    };
    ask();
    return watchLiveHub(ask);
  }, [wanted]);
  return useSyncExternalStore(watchMenus, () => menus);
}

const NO_PAGES: Menu = [];

export const useHubSettingsMenu = (environmentId: EnvironmentId): Menu =>
  useHubSettingsMenus([environmentId]).get(environmentId) ?? NO_PAGES;
