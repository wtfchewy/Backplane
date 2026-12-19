import { expect, it } from "vite-plus/test";

import type { HubThread } from "./hub.ts";
import type { HubStore } from "./store.ts";
import { nextPlan, planNewThread, planOf, setPlan } from "./plan.ts";

it("reads the mode the hub holds", () => {
  const held = (interaction: string, once: boolean) =>
    planOf({ planMode: { phase: "armed", interaction, once, pending: false } });
  expect(planOf(undefined)).toBe("off");
  expect(held("default", false)).toBe("off");
  expect(held("plan", true)).toBe("once");
  expect(held("plan", false)).toBe("always");
});

it("goes round: one turn, always, off", () => {
  expect([nextPlan("off"), nextPlan("once"), nextPlan("always")]).toEqual([
    "once",
    "always",
    "off",
  ]);
});

it("gives a new thread its draft's mode once, and only an agent that plans", async () => {
  const sent: Array<unknown> = [];
  const store = {
    hub: {
      call: (method: string, params: unknown) => {
        sent.push([method, params]);
        return Promise.resolve({});
      },
    },
  } as unknown as HubStore;
  const thread = (id: string, provider: string) => ({ id, provider }) as HubThread;
  await setPlan("a", "once");
  await setPlan("b", "always");
  await setPlan("c", "once");
  await planNewThread(store, thread("a", "claude"));
  await planNewThread(store, thread("a", "claude"));
  await planNewThread(store, thread("b", "claude"));
  await planNewThread(store, thread("c", "codex"));
  expect(sent).toEqual([
    ["thread.planonce", { thread: "a", on: true }],
    ["thread.pick", { thread: "b", action: "interaction", value: "plan" }],
  ]);
});
