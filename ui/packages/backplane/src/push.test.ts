import { expect, it } from "vite-plus/test";

import { gitNote, pushFailure, pushOutcome } from "./push.ts";

it("finds the pull request among git's lines", () => {
  expect(pushOutcome("commit: abc fix\npush: fix\npr: https://example.com/pull/4")).toEqual({
    lines: "commit: abc fix\npush: fix",
    pullRequest: "https://example.com/pull/4",
  });
});

it("says which step stopped, without the ones that worked", () => {
  const failed =
    "commit: nothing to commit\npush: fix\nerror: pr: To get started, run:\ngh auth login";
  expect(pushFailure(failed)).toEqual({
    step: "pr",
    reason: "To get started, run:\ngh auth login",
    pullRequest: null,
  });
  expect(pushFailure("error: commit: no name set").step).toBe("commit");
  expect(pushFailure("the hub is restarting")).toEqual({
    step: null,
    reason: "the hub is restarting",
    pullRequest: null,
  });
});

it("opens the pull request a branch already has", () => {
  const exists =
    'push: fix\nerror: pr: a pull request for branch "fix" into branch "main" already exists:\nhttps://example.com/pull/4';
  expect(pushFailure(exists).pullRequest).toBe("https://example.com/pull/4");
});

it("puts the hub's note of a git action in words", () => {
  expect(gitNote("commit_push: commit: ab12 fix\npush: main")).toBe(
    "Committed ab12 fix and pushed main",
  );
  expect(gitNote("commit_push: commit: nothing to commit\npush: main -> origin/main")).toBe(
    "Pushed main",
  );
  expect(gitNote("commit_push_pr: push: fix\nerror: pr: sign in first")).toBe(
    "Pushed, but could not create the pull request: sign in first",
  );
  expect(gitNote("commit_push_pr: push: fix\npr: https://example.com/pull/4")).toBe(
    "Pull request ready: https://example.com/pull/4",
  );
  expect(gitNote("a note of something else")).toBe("a note of something else");
});
