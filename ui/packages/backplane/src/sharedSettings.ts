/**
 * The settings the UI keeps in its own list but the hub decides, so every device agrees: starred
 * models, and where new threads work.
 */
import { type ServerSettings, type ServerSettingsPatch } from "@t3tools/contracts";

import type { HubConnection, HubHello, HubPush } from "./hub.ts";
import { hubProviderForInstance, instanceForHubProvider } from "./map.ts";

type Shared = Pick<ServerSettings, "favorites"> & {
  readonly defaultThreadEnvMode: NonNullable<ServerSettings["defaultThreadEnvMode"]>;
};

function favoritesOf(keys: ReadonlyArray<string>): NonNullable<ServerSettings["favorites"]> {
  return keys.flatMap((key) => {
    const slash = key.indexOf("/");
    if (slash < 1 || slash === key.length - 1) return [];
    return [{ provider: instanceForHubProvider(key.slice(0, slash)), model: key.slice(slash + 1) }];
  });
}

const envModeOf = (threadEnv: unknown) => (threadEnv === "local" ? "local" : "worktree");

export const sharedSettingsOf = (hello: HubHello): Shared => ({
  favorites: favoritesOf(hello.favoriteModels ?? []),
  defaultThreadEnvMode: envModeOf(hello.threadEnv),
});

/** What a push changes, or null when it is about something else. */
export function sharedSettingsFrom(push: HubPush): Partial<Shared> | null {
  if (push.k === "favorites") return { favorites: favoritesOf(push.favorites as string[]) };
  if (push.k === "threadEnv") return { defaultThreadEnvMode: envModeOf(push.threadEnv) };
  return null;
}

/** Stars and unstars on the hub, and answers with the models starred now (null: the patch stars none). */
export async function saveFavorites(
  hub: HubConnection,
  { setModelFavorites = [] }: ServerSettingsPatch,
): Promise<Pick<Shared, "favorites"> | null> {
  let saved: ReadonlyArray<string> | null = null;
  for (const { provider, model, favorite } of setModelFavorites) {
    const { favorites } = await hub.call<{ readonly favorites: ReadonlyArray<string> }>(
      "models.favorite",
      { provider: hubProviderForInstance(provider), model, on: favorite },
    );
    saved = favorites;
  }
  return saved && { favorites: favoritesOf(saved) };
}
