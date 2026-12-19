import { describe, expect, it } from "vite-plus/test";

import { changedCount, designChangesIn } from "./designChanges";

const changed = (path: string) => ({ path, how: "changed" as const });

describe("designChangesIn", () => {
  it("leaves out the window layout KiCad saves beside a board", () => {
    const board = changed("psu/psu.kicad_pcb");
    expect(designChangesIn([changed("psu/psu.kicad_prl"), board])).toEqual([board]);
  });
});

describe("changedCount", () => {
  it("counts a board once, also when the thread's diff has it", () => {
    const files = [{ path: "main.c" }, { path: "a.kicad_pcb" }];
    expect(changedCount(files, [changed("a.kicad_pcb"), changed("a.kicad_sch")])).toBe(3);
    expect(changedCount([], [])).toBe(0);
  });
});
