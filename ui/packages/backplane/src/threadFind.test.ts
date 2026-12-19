import { ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { HubEntry, HubThread } from "./hub.ts";
import { projectionOf } from "./map.ts";
import { findInThread } from "./threadFind.ts";

const thread: HubThread = {
  id: "t1",
  project: "p1",
  title: "Route the USB pair",
  state: "idle",
  updatedAt: 1_000,
  pinned: false,
  settled: false,
  archived: false,
  provider: "claude",
  model: "",
  waiting: 0,
};
const say = (id: string, kind: HubEntry["kind"], text: string): HubEntry => ({
  id,
  kind,
  text,
  at: 1_000,
});
const projection = projectionOf(thread, [
  say("m1", "user", "Check C2 and c2"),
  say("s1", "step", "C2"),
  say("a1", "assistant", "**C2** is 10 nF"),
]);
const find = (query: string, extra = {}) =>
  findInThread(projection, { threadId: ThreadId.make("t1"), query, ...extra }, undefined);

describe("findInThread", () => {
  it("counts hits in messages only, any case, and starts at the first", () => {
    const result = find("c2");
    expect(result.totalMatches).toBe(3);
    expect(result.activeIndex).toBe(0);
    expect(result.match).toMatchObject({ entryId: "m1", occurrence: 0 });
  });

  it("steps from a hit and wraps", () => {
    const start = { entryId: "m1", occurrence: 1 };
    expect(find("c2", { start, offset: 1 }).match).toMatchObject({ entryId: "a1", occurrence: 0 });
    expect(find("c2", { start, offset: 2 }).activeIndex).toBe(0);
    expect(find("c2", { offset: -1 }).activeIndex).toBe(2);
  });

  it("finds text across Markdown marks", () => {
    expect(find("C2 is 10").totalMatches).toBe(1);
  });

  it("says when there is nothing", () => {
    expect(find("U7")).toMatchObject({ totalMatches: 0, match: null });
  });
});
