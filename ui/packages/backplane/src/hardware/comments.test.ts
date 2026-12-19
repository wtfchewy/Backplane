import { describe, expect, it } from "vite-plus/test";

import { commentThreads, pinsOn, placeOf, type ReviewComment } from "./comments.ts";
import { fileIn } from "./shownFile.ts";

const comment = (id: string, more: Partial<ReviewComment> = {}): ReviewComment => ({
  id,
  text: id,
  by: "person",
  at: 1,
  parent: "",
  resolved: false,
  file: "a.kicad_pcb",
  layer: "",
  x: 1.234,
  y: 2,
  item: "",
  ...more,
});

describe("review comments", () => {
  const threads = commentThreads([
    comment("done", { resolved: true }),
    comment("first"),
    comment("answer", { parent: "first" }),
    comment("other", { file: "b.kicad_sch" }),
  ]);

  it("puts replies under their comment and resolved ones last", () => {
    expect(threads.map(({ comment: { id }, replies }) => [id, replies.map((r) => r.id)])).toEqual([
      ["first", ["answer"]],
      ["other", []],
      ["done", []],
    ]);
  });

  it("pins only the open ones of the file on show", () => {
    expect(pinsOn(threads, "a.kicad_pcb").map(({ id }) => id)).toEqual(["first"]);
    expect(pinsOn(threads, "")).toEqual([]);
  });

  it("names a place by its part, else in millimetres", () => {
    expect(placeOf(comment("a"))).toBe("1.23, 2 mm");
    expect(placeOf(comment("a", { item: "R4" }))).toBe("R4");
  });

  it("reads a file from the project's folder", () => {
    expect(fileIn("/p/board", "/p/board/sub/a.kicad_pcb")).toBe("sub/a.kicad_pcb");
    expect(fileIn("/p/board", "/p/board2/a.kicad_pcb")).toBe("/p/board2/a.kicad_pcb");
    expect(fileIn("C:\\p", "C:\\p\\sub\\a.kicad_pcb")).toBe("sub/a.kicad_pcb");
    expect(fileIn("/p", "a.kicad_pcb")).toBe("a.kicad_pcb");
  });
});
