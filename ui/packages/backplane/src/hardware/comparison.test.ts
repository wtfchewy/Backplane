import { describe, expect, it, vi } from "vite-plus/test";

import { comparedWith, compareWith, onComparison, versionBefore } from "./comparison.ts";

const version = (kind: string, label: string) => ({ kind, label, commit: `${kind}-${label}` });

describe("versionBefore", () => {
  it("is the thread's first turn, not where the main branch was last pushed", () => {
    const versions = [
      version("snap", "Before turn 2"),
      version("snap", "Before turn 1"),
      version("head", "HEAD"),
      version("base", "origin/main"),
    ];
    expect(versionBefore(versions)?.label).toBe("Before turn 1");
  });

  it("is where the branch began when no turn was kept", () => {
    expect(versionBefore([version("head", "HEAD"), version("base", "main")])?.label).toBe("main");
  });

  it("is nothing before the first turn", () => {
    expect(versionBefore([version("head", "HEAD"), version("branch", "main")])).toBeNull();
  });
});

describe("compareWith", () => {
  it("keeps one version for each drawing of a thread, and says when it changes", () => {
    const heard = vi.fn();
    const stop = onComparison(heard);
    const before = version("snap", "Before turn 1");
    compareWith("t1", "board", before);
    compareWith("t1", "board", before);
    expect(comparedWith("t1", "board")).toEqual(before);
    expect(comparedWith("t1", "schematic")).toBeNull();
    expect(comparedWith("t2", "board")).toBeNull();
    compareWith("t1", "board", null);
    expect(comparedWith("t1", "board")).toBeNull();
    expect(heard.mock.calls).toEqual([
      ["t1", "board"],
      ["t1", "board"],
    ]);
    stop();
  });
});
