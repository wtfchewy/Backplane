import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { canFallbackLocalFileToPath, folderDropTarget } from "./folderDrop";

const environmentId = EnvironmentId.make("saved-local");

describe("folderDropTarget", () => {
  it("is local only on the computer the hub runs on", () => {
    expect(folderDropTarget(environmentId, environmentId)).toBe("local");
    expect(folderDropTarget(environmentId, null)).toBe("remote");
    expect(folderDropTarget(environmentId, "another")).toBe("remote");
  });
});

describe("canFallbackLocalFileToPath", () => {
  const allowed = {
    runtimeMode: "full-access" as const,
    runtimeModeCeilingDenial: undefined,
    runtimeModeLimits: [],
    canInsertComposerText: true,
    target: "local" as const,
  };

  it.each([
    ["local full-access", allowed, true],
    ["remote environment", { ...allowed, target: "remote" as const }, false],
    ["auto mode", { ...allowed, runtimeMode: "auto" as const }, false],
    ["supervised mode", { ...allowed, runtimeMode: "approval-required" as const }, false],
    ["auto-accept-edits mode", { ...allowed, runtimeMode: "auto-accept-edits" as const }, false],
    [
      "managed ceiling denial",
      { ...allowed, runtimeModeCeilingDenial: "Org limits threads to Auto." },
      false,
    ],
    [
      "provider folder limit on full-access",
      {
        ...allowed,
        runtimeModeLimits: [{ mode: "full-access" as const, reason: "project-settings" as const }],
      },
      false,
    ],
    ["composer cannot accept text", { ...allowed, canInsertComposerText: false }, false],
  ] as const)("handles %s", (_label, input, expected) => {
    expect(canFallbackLocalFileToPath(input)).toBe(expected);
  });
});
