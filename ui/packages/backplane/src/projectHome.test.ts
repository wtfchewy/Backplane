import { expect, it } from "vite-plus/test";

import { GOAL_TEMPLATE, hasGoal } from "./projectHome.ts";

it("takes a goal of headings alone for none", () => {
  expect(hasGoal("")).toBe(false);
  expect(hasGoal(GOAL_TEMPLATE)).toBe(false);
  expect(hasGoal("# Goal\n\nA lamp\n")).toBe(true);
});
