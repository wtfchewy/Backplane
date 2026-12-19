import { expect, it } from "vite-plus/test";

import { noDrawing, saidOf } from "./noDrawing.ts";

it("never passes on the hub's codes", () => {
  const missing = noDrawing("board", "@bp.file-missing:amp.kicad_pcb");
  expect(missing).toEqual({ kind: "missing", file: "amp.kicad_pcb" });
  expect(saidOf(missing)).toBe("amp.kicad_pcb is not there: it was moved or deleted.");
  expect(saidOf(noDrawing("board", "@bp.file-unread"))).not.toContain("@bp");
});

it("tells an empty project from a failure", () => {
  for (const why of [
    "",
    "No board in this project yet",
    "No schematic in this project yet",
    "No 3D model yet",
    "No Gerber files in this project yet",
    "No mechanical parts in this project yet",
    "No board to compare these Gerbers against.",
    "Gerbers of a project on another machine are not shown yet",
  ]) {
    expect(noDrawing("board", why).kind, why).toBe("none");
  }
  for (const why of ["The file is too large", "kicad-cli failed"]) {
    expect(noDrawing("board", why), why).toEqual({ kind: "failed", text: why });
  }
});
