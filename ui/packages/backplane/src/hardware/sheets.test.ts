import { expect, it } from "vite-plus/test";

import { sheetAt, sheetOn, sheetTreeOf } from "./sheets.ts";

const tree = sheetTreeOf(
  [
    "0\t0\t\t/amp/top.kicad_sch",
    "1\t0\tPower\t/amp/power.kicad_sch",
    "2\t0\tRegulator\t/amp/reg.kicad_sch",
    "1\t0\tAudio\t/amp/audio.kicad_sch",
  ].join("\n"),
  ["/amp/power.kicad_sch\t1 1 5 5", "/amp/top.kicad_sch\t10 10 30 20\t40 10 60 20"].join("\n"),
);

it("lists the sheets, the top one named after its file", () => {
  expect(tree.sheets.map(({ depth, name }) => `${depth} ${name}`)).toEqual([
    "0 top",
    "1 Power",
    "2 Regulator",
    "1 Audio",
  ]);
});

it("opens the sheet whose symbol is under the point", () => {
  expect(sheetAt(tree, "/amp/top.kicad_sch", [50, 15])).toBe("/amp/audio.kicad_sch");
  expect(sheetAt(tree, "/amp/top.kicad_sch", [35, 15])).toBeUndefined();
  expect(sheetAt(tree, "/amp/power.kicad_sch", [2, 2])).toBe("/amp/reg.kicad_sch");
  expect(sheetAt(tree, "/amp/audio.kicad_sch", [2, 2])).toBeUndefined();
});

it("shows the top sheet until one is picked", () => {
  expect(sheetOn(tree.sheets, "")?.name).toBe("top");
  expect(sheetOn(tree.sheets, "reg.kicad_sch")?.name).toBe("Regulator");
  expect(sheetOn(tree.sheets, "gone.kicad_sch")).toBeUndefined();
});
