import { describe, expect, it } from "vite-plus/test";

import { cadEditorEvent, cadEditorUrl, cadLinks, isCadFile } from "./cadEditor.ts";

describe("the CAD editor", () => {
  it("opens what SolidCraft can save", () => {
    expect(["mech/case.sc", "mech/Case.STEP", "a.glb"].map(isCadFile)).toEqual([true, true, true]);
    expect(["mech/case.txt", "mech/.sc", "", "board.kicad_pcb"].some(isCadFile)).toBe(false);
  });

  it("follows only links by a plain name to a file that is there", () => {
    expect(
      cadLinks([
        { written: "arm.sc", file: "mech/arm.sc", state: "ok" },
        { written: "lost.sc", file: "mech/lost.sc", state: "missing" },
        { written: "../up.sc", file: "up.sc", state: "ok" },
        { written: "nowhere.sc" },
      ]),
    ).toEqual([["arm.sc", "mech/arm.sc"]]);
    expect(cadLinks(undefined)).toEqual([]);
  });

  it("names the part, the theme and the links in the address", () => {
    const at = (more = {}) =>
      new URL(
        cadEditorUrl({
          thread: "t1",
          path: "mech/a & b.sc",
          light: false,
          readOnly: false,
          links: [],
          ...more,
        }),
        "http://hub",
      );
    expect(at().pathname).toBe("/solidcraft-web/");
    expect(Object.fromEntries(at().searchParams)).toEqual({
      thread: "t1",
      path: "mech/a & b.sc",
      theme: "dark",
    });
    const copy = at({ readOnly: true, light: true, links: [["arm.sc", "mech/arm.sc"]] });
    expect(copy.searchParams.get("readonly")).toBe("1");
    expect(copy.searchParams.get("theme")).toBe("light");
    expect(copy.searchParams.get("links")).toBe('[["arm.sc","mech/arm.sc"]]');
  });

  it("reads the frame's messages", () => {
    expect(
      cadEditorEvent({ type: "bp:solidcraft:stage", stage: "wasm", done: 5, total: 20 }),
    ).toEqual({ kind: "loading", percent: 25 });
    expect(
      cadEditorEvent({ type: "bp:solidcraft:stage", stage: "wasm", done: 5, total: 0 }),
    ).toEqual({ kind: "loading", percent: null });
    expect(cadEditorEvent({ type: "bp:solidcraft:ready", loadMs: 3 })).toEqual({ kind: "ready" });
    expect(cadEditorEvent({ type: "bp:solidcraft:error", op: "save", error: "no" })).toEqual({
      kind: "failed",
      saving: true,
      text: "no",
    });
    expect(cadEditorEvent({ type: "bp:solidcraft:diag" })).toBeNull();
    expect(cadEditorEvent("x")).toBeNull();
  });
});
