import { describe, expect, it } from "vite-plus/test";

import { type CloneJob, newCloneId, withJobPush } from "./clone.ts";

const job = (id: string, phase: string): CloneJob => ({
  id,
  repo: "sam/board",
  state: "running",
  phase,
  pct: null,
  detail: "",
  error: "",
  signin: false,
  notes: [],
  hold: false,
  project: "",
});

describe("clone jobs", () => {
  it("follows only the job this window started", () => {
    const mine = job("w1-a", "Connecting");
    const next = { k: "clone", clone: job("w1-a", "Receiving objects") };
    expect(withJobPush(mine, "w1-a", next)?.phase).toBe("Receiving objects");
    expect(withJobPush(mine, "w1-a", { k: "clone", clone: job("other", "Done") })).toBe(mine);
    expect(withJobPush(null, null, next)).toBeNull();
    expect(withJobPush(mine, "w1-a", { k: "thread" })).toBe(mine);
  });

  it("makes ids the hub takes", () => {
    expect(newCloneId(1_765_000_000_000, 0.5)).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });
});
