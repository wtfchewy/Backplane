import { expect, it } from "vite-plus/test";

import { aeChunkColor, aeLayerSwatchRgb } from "./theme.ts";
import { askSpotlight, dropSpotlight, spotlightOn } from "./spotlight.ts";
import { DESIGN_PANELS, hardwareViewsOf, isDrawing } from "../views.ts";

it("offers the design panels with a KiCad project only", () => {
  expect(hardwareViewsOf({ mech: true })).toEqual(["mech"]);
  expect(hardwareViewsOf({ schematic: true })).toEqual(["schematic", ...DESIGN_PANELS]);
  expect(hardwareViewsOf({ board: true })).toEqual(["board", "3d", ...DESIGN_PANELS]);
  expect(isDrawing("board")).toBe(true);
  expect(isDrawing("bom")).toBe(false);
});

it("holds a spotlight for its own thread and drawing until it is taken", () => {
  const ask = { thread: "t1", view: "board", refs: ["R1"], box: null } as const;
  askSpotlight(ask);
  expect(spotlightOn("t1", "schematic")).toBeNull();
  expect(spotlightOn("t2", "board")).toBeNull();
  expect(spotlightOn("t1", "board")).toBe(ask);
  dropSpotlight({ ...ask });
  expect(spotlightOn("t1", "board")).toBe(ask);
  dropSpotlight(ask);
  expect(spotlightOn("t1", "board")).toBeNull();
});

it("draws a comparison's marks in the hub's own colours, over a fainter board", () => {
  const compared = "0|/amp|diff\ngit\t/amp/.git\tabc\t4\t/amp/amp.kicad_pcb\n/amp/amp.kicad_pcb";
  expect(aeChunkColor(false, compared, 26, 0xff0000, 1, false)).toEqual([0xff0000, 1]);
  const [, plain] = aeChunkColor(false, "0|/amp|", 5, 0x0000ff, 1, false);
  const [, faint] = aeChunkColor(false, compared, 5, 0x0000ff, 1, false);
  expect(faint).toBeLessThan(plain);
  expect(aeLayerSwatchRgb(false, compared, 27, 0xffaa00)).toBe(0xffaa00);
});
