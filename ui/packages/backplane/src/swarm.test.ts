import { describe, expect, it } from "vite-plus/test";

import type { HubThread } from "./hub.ts";
import { threadShellOf } from "./map.ts";
import { roomThreadId } from "./crew.ts";
import { isSwarmListed, swarmEntries, swarmRow, type HubSwarm, type SwarmPost } from "./swarm.ts";

const NOW = 1_800_000_000_000;
const swarm: HubSwarm = {
  id: "r1",
  name: "Power stage",
  project: "p1",
  goal: "Pick the MOSFETs",
  state: "active",
  reason: "",
  members: 2,
  last: NOW,
};
const member = (state: HubThread["state"]): HubThread => ({
  id: `t-${state}`,
  project: "p1",
  title: "opus",
  state,
  updatedAt: NOW,
  pinned: false,
  settled: false,
  archived: false,
  provider: "claude",
  model: "",
  waiting: 0,
  swarm: "r1",
});
const post = (change: Partial<SwarmPost>): SwarmPost => ({
  id: "m1",
  from: "opus",
  thread: "t1",
  text: "Use a half bridge.",
  tags: [],
  files: [],
  guard: false,
  at: NOW,
  ...change,
});

describe("a swarm's row", () => {
  it("says what its members are doing, the person's part first", () => {
    const state = (...members: ReadonlyArray<HubThread["state"]>) =>
      swarmRow(swarm, members.map(member)).state;
    expect(state("idle", "idle")).toBe("idle");
    expect(state("idle", "working")).toBe("working");
    expect(state("working", "failed")).toBe("failed");
    expect(state("failed", "asking")).toBe("asking");
  });

  it("asks for the person when a guard paused it, not when they did", () => {
    const paused = (reason: string) =>
      swarmRow({ ...swarm, state: "paused", reason }, [member("working")]).state;
    expect(paused("budget")).toBe("asking");
    expect(paused("person")).toBe("idle");
  });

  it("is done at a synthesis, and quiet when stopped", () => {
    expect(swarmRow({ ...swarm, state: "done" }, []).status).toBe("finished");
    expect(swarmRow({ ...swarm, state: "stopped" }, []).status).toBe("inactive");
  });

  it("holds its members as a thread holds its subagents", () => {
    expect(threadShellOf(member("working")).lineage).toMatchObject({
      parentThreadId: roomThreadId("r1"),
      relationshipToParent: "subagent",
    });
  });
});

describe("the list", () => {
  it("drops an ended swarm once it was looked at, or a day later", () => {
    const done = { ...swarm, state: "done" } as const;
    expect(isSwarmListed(swarm, NOW + 1, NOW)).toBe(true);
    expect(isSwarmListed(done, 0, NOW + 1)).toBe(true);
    expect(isSwarmListed(done, NOW + 1, NOW + 2)).toBe(false);
    expect(isSwarmListed(done, 0, NOW + 2 * 24 * 60 * 60 * 1000)).toBe(false);
  });
});

describe("the board", () => {
  it("names who wrote each post, with its tags and the files it claims", () => {
    const [claim] = swarmEntries([
      post({ tags: ["claim"], files: ["boards/main.kicad_pcb", "a.c"] }),
    ]);
    expect(claim).toMatchObject({
      kind: "assistant",
      text: "**opus** (claim)\n\nUse a half bridge.\n\n`boards/main.kicad_pcb`, `a.c`",
    });
  });

  it("shows the person's posts as theirs and the hub's as notes", () => {
    expect(
      swarmEntries([
        post({ from: "you", thread: "", text: "Cheaper, please." }),
        post({ from: "hub", thread: "", guard: true, text: "Paused by the person." }),
        post({ from: "hub", thread: "", guard: true, text: "Started.\n\nCompare two." }),
      ]).map(({ kind, text }) => [kind, text]),
    ).toEqual([
      ["user", "Cheaper, please."],
      ["note", "Paused by the person."],
      ["assistant", "Started.\n\nCompare two."],
    ]);
  });
});
