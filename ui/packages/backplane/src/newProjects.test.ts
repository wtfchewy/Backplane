import { describe, expect, it } from "vite-plus/test";

import { folderNameOf } from "./newProjects.ts";
import { pushOutcome } from "./push.ts";

describe("new project folders", () => {
  it("keeps a name that is already a folder name", () => {
    expect(folderNameOf("Motor driver v2")).toBe("Motor driver v2");
  });
  it("never leaves the projects folder", () => {
    expect(folderNameOf("../../etc/passwd")).toBe("etc-passwd");
    expect(folderNameOf("..")).toBe("project");
    expect(folderNameOf(" a:b/c ")).toBe("a-b-c");
  });
});

describe("push outcomes", () => {
  it("takes the pull request's address out of git's lines", () => {
    expect(
      pushOutcome("commit: Update board\npush: ok\npr: https://example.com/sam/board/pull/4"),
    ).toEqual({
      lines: "commit: Update board\npush: ok",
      pullRequest: "https://example.com/sam/board/pull/4",
    });
  });
  it("has no address when only pushing, or when the request failed", () => {
    expect(pushOutcome("push: ok").pullRequest).toBeNull();
    expect(pushOutcome("pr: could not be made").pullRequest).toBeNull();
  });
});
