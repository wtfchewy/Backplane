import { expect, it } from "vite-plus/test";

import { longerScopesOf } from "@t3tools/backplane/approvalCards";
import { jobActions, openJobs, type BotJob } from "@t3tools/backplane/botWork";
import { momentOf, valuesOf } from "./lines";

const job = (over: Partial<BotJob>): BotJob => ({
  action_id: "a",
  bot_id: "b",
  state: "running",
  title_key: "task.title.other",
  args: [],
  tone: "neutral",
  allowed_actions: [],
  ...over,
});

it("writes a line's values and knows which are missing", () => {
  const at = Date.UTC(2026, 11, 22, 12);
  const values = valuesOf([
    { k: "machine", v: "bench" },
    { k: "until", v: at, as: "datetime" },
    { k: "total", v: 3 },
  ]);
  expect(values.get("machine")).toBe("bench");
  expect(values.get("until")).toBe(momentOf(at));
  expect(values.get("total")).toBe("3");
  expect(values.has("machine", "total")).toBe(true);
  expect(values.has("machine", "version")).toBe(false);
});

it("lists only a bot's jobs that still matter", () => {
  const jobs = ["running", "succeeded", "cancelled", "failed"].map((state) => job({ state }));
  expect(openJobs(jobs).map(({ state }) => state)).toEqual(["running", "failed"]);
});

it("never offers to repeat a job that may have been done", () => {
  const allowed_actions = [{ id: "check_result" }, { id: "run_again" }];
  expect(jobActions(job({ state: "outcome_unknown", allowed_actions }))).toEqual(["check_result"]);
  expect(jobActions(job({ state: "failed", allowed_actions }))).toEqual([
    "check_result",
    "run_again",
  ]);
});

it("offers the longer answers the hub allows for an approval", () => {
  expect(longerScopesOf(undefined)).toEqual({ presets: [], project: null });
  const presets = [{ hours: 24, until_ms: 1 }];
  expect(
    longerScopesOf({
      approval_id: "a",
      status: "pending",
      scopes: [
        { scope: "until_time", args: [], presets },
        { scope: "this_project", args: [{ k: "project", v: "amp" }] },
      ],
    }),
  ).toEqual({ presets, project: "amp" });
});
