import { expect, it } from "vite-plus/test";

import { boardOver, isDesignFile, listedAs } from "./designFile.ts";

it("knows the files that have a view", () => {
  expect(["a.kicad_pcb", "b.KICAD_SCH", "mech/case.step"].every(isDesignFile)).toBe(true);
  expect(["a.kicad_pro", "a.kicad_pcb.txt", "README.md"].some(isDesignFile)).toBe(false);
});

it("finds a listed file by its full path, the closest one first", () => {
  const boards = ["main", "boards/psu/main"];
  expect(listedAs("main", boards)).toBe("main");
  expect(listedAs("/home/user/amp/main", boards)).toBe("main");
  expect(listedAs("/home/user/amp/boards/psu/main", boards)).toBe("boards/psu/main");
  expect(listedAs("domain", boards)).toBeUndefined();
});

it("takes a sheet for the board in its folder", () => {
  const board = (value: string) =>
    ({ value, label: value, default: false, pcb: "", sch: "", project: "" }) as const;
  const boards = [board("amp.kicad_pcb"), board("boards/psu/psu.kicad_pcb")];
  expect(boardOver("/amp/boards/psu/reg.kicad_sch", boards)?.value).toBe(
    "boards/psu/psu.kicad_pcb",
  );
  expect(boardOver("boards/psu/reg.kicad_sch", boards)?.value).toBe("boards/psu/psu.kicad_pcb");
  expect(boardOver("/amp/input.kicad_sch", boards)?.value).toBe("amp.kicad_pcb");
});
