import { describe, expect, it } from "vite-plus/test";

import { newBytes } from "./terminals.ts";
import { beforePatch, filesOfDiff } from "./workspace.ts";

describe("a unified diff's files", () => {
  it("counts lines and follows a rename", () => {
    const files = filesOfDiff(
      [
        "diff --git a/README.md b/README.md",
        "--- a/README.md",
        "+++ b/README.md",
        "@@ -1 +1,2 @@",
        " # Board",
        "+a line",
        "diff --git a/old.c b/new.c",
        "similarity index 90%",
        "rename from old.c",
        "rename to new.c",
        "--- a/old.c",
        "+++ b/new.c",
        "@@ -1 +1 @@",
        "-a",
        "+b",
        "",
      ].join("\n"),
    );
    expect(files.map(({ patch: _, ...file }) => file)).toEqual([
      { path: "README.md", previousPath: null, additions: 1, deletions: 0 },
      { path: "new.c", previousPath: "old.c", additions: 1, deletions: 1 },
    ]);
  });

  it("lists a binary file with no lines", () => {
    expect(
      filesOfDiff("diff --git a/a.png b/a.png\nBinary files a/a.png and b/a.png differ\n"),
    ).toMatchObject([{ path: "a.png", additions: 0, deletions: 0 }]);
  });
});

describe("a file before its patch", () => {
  it("keeps the lines no hunk shows", () => {
    const patch = [
      "diff --git a/a b/a",
      "--- a/a",
      "+++ b/a",
      "@@ -2,2 +2,3 @@",
      " two",
      "-three",
      "+THREE",
      "+3.5",
      "@@ -6,2 +7,1 @@",
      " six",
      "-seven",
      "",
    ].join("\n");
    expect(beforePatch("one\ntwo\nTHREE\n3.5\nfour\nfive\nsix\neight\n", patch)).toBe(
      "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n",
    );
  });

  it("is empty for a new file and whole for a deleted one", () => {
    expect(beforePatch("a\nb\n", "--- /dev/null\n+++ b/a\n@@ -0,0 +1,2 @@\n+a\n+b\n")).toBe("");
    expect(beforePatch("", "--- a/a\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-a\n-b\n")).toBe("a\nb\n");
  });

  it("takes a hunk that only removes", () => {
    expect(beforePatch("a\nc\n", "--- a/a\n+++ b/a\n@@ -2 +1,0 @@\n-b\n")).toBe("a\nb\nc\n");
  });
});

describe("a shell's output", () => {
  const bytes = new Uint8Array([1, 2, 3]);

  it("skips what the screen already shows", () => {
    expect(newBytes(12, 10, bytes)).toEqual(new Uint8Array([3]));
    expect(newBytes(20, 10, bytes)).toEqual(new Uint8Array([]));
  });

  it("says when some was missed", () => {
    expect(newBytes(9, 10, bytes)).toBeNull();
  });
});
