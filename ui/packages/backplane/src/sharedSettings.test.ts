import { describe, expect, it } from "vite-plus/test";

import type { HubConnection, HubHello } from "./hub.ts";
import { saveFavorites, sharedSettingsFrom, sharedSettingsOf } from "./sharedSettings.ts";

const hello: HubHello = { name: "bench", version: "1", epoch: "1" };

describe("settings the hub decides", () => {
  it("reads them from the hello", () => {
    expect(sharedSettingsOf(hello)).toEqual({ favorites: [], defaultThreadEnvMode: "worktree" });
    expect(
      sharedSettingsOf({
        ...hello,
        threadEnv: "local",
        favoriteModels: ["opencode/vendor/model", "broken", "claude/"],
      }),
    ).toEqual({
      favorites: [{ provider: "opencode", model: "vendor/model" }],
      defaultThreadEnvMode: "local",
    });
  });

  it("follows a change made elsewhere", () => {
    expect(sharedSettingsFrom({ k: "threadEnv", threadEnv: "auto" })).toEqual({
      defaultThreadEnvMode: "worktree",
    });
    expect(sharedSettingsFrom({ k: "favorites", favorites: ["claude/opus"] })).toEqual({
      favorites: [{ provider: "claudeAgent", model: "opus" }],
    });
    expect(sharedSettingsFrom({ k: "thread" })).toBeNull();
  });

  it("stars on the hub, and leaves it alone for other settings", async () => {
    const sent: Array<unknown> = [];
    const hub = {
      call: (method: string, params: unknown) => {
        sent.push([method, params]);
        return Promise.resolve({ favorites: ["claude/opus"] });
      },
    } as unknown as HubConnection;
    expect(await saveFavorites(hub, {})).toBeNull();
    const change = {
      ...sharedSettingsOf({ ...hello, favoriteModels: ["claude/opus"] }).favorites![0]!,
      favorite: true,
    };
    expect(await saveFavorites(hub, { setModelFavorites: [change] })).toEqual({
      favorites: [{ provider: "claudeAgent", model: "opus" }],
    });
    expect(sent).toEqual([["models.favorite", { provider: "claude", model: "opus", on: true }]]);
  });
});
