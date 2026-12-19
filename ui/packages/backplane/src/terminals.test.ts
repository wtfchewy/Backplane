import { describe, expect, it } from "vite-plus/test";

import { commandEnd } from "./terminals.ts";

describe("commandEnd", () => {
  it.each([
    ["running", "running"],
    ["done 0", "finished"],
    ["done 3", "failed"],
    ["exited 0", "finished"],
    ["exited 137", "failed"],
    ["exited -1", "failed"],
    ["failed to start", "failed"],
    ["stopped", "stopped"],
    ["", undefined],
  ] as const)("reads %s as %s", (state, end) => {
    expect(commandEnd(state)).toBe(end);
  });
});
