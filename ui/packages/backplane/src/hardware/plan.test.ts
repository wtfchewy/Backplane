import { expect, it } from "vite-plus/test";

import type { PlanLayer } from "./planModel.ts";
import {
  drawingOf,
  editedDrawing,
  editedLayers,
  findItem,
  panelOf,
  railsOf,
  shownLayers,
  stepStates,
  withLayer,
} from "./plan.ts";

const layers: ReadonlyArray<PlanLayer> = [
  { layer: "F.Cu", role: "signal", items: [{ id: "usb", kind: "corridor", state: "proposed" }] },
  { layer: "In1.Cu", role: "power", items: [{ id: "gnd", kind: "plane", state: "approved" }] },
  { layer: "B.Cu", role: "signal", items: [] },
];

it("shows an edit before the hub has it", () => {
  const after = editedLayers(layers, { usb: { width: 2 }, gnd: { deleted: true } });
  expect(after[0]?.items).toEqual([
    { id: "usb", kind: "corridor", state: "edited", width: 2, edited: true },
  ]);
  expect(after[1]?.items).toEqual([]);
  expect(layers[0]?.items?.[0]?.state).toBe("proposed");
});

it("lists an item under the layer it was moved to", () => {
  const after = editedLayers(layers, { usb: { layer: "B.Cu" } });
  expect(after.map((layer) => layer.items?.map(({ id }) => id))).toEqual([[], ["gnd"], ["usb"]]);
  expect(findItem(after, "usb")?.layer).toBe("B.Cu");
  expect(findItem(after, "none")).toBeNull();
});

it("drops an edit of a layer the plan does not have", () => {
  const after = editedLayers(layers, { usb: { layer: "In9.Cu" } });
  expect(findItem(after, "usb")?.layer).toBe("F.Cu");
});

it("edits the drawing without touching what the hub sent", () => {
  const drawing = drawingOf({
    draw: { bands: [{ id: "usb", layer: "F.Cu", state: "proposed" }] },
    placements: [{ id: "g1" }],
  });
  const after = editedDrawing(drawing, { usb: { path: [[0, 0]] }, g1: { deleted: true } });
  expect(after.bands[0]).toMatchObject({ path: [[0, 0]], state: "edited" });
  expect(after.placements).toEqual([]);
  expect(drawing.bands[0]?.state).toBe("proposed");
});

it("draws a pair of layers, and swaps the second for the one asked for", () => {
  const start = shownLayers(layers, []);
  expect(start).toEqual(["F.Cu", "In1.Cu"]);
  expect(withLayer(start, "B.Cu")).toEqual(["F.Cu", "B.Cu"]);
  expect(withLayer(start, "F.Cu")).toBe(start);
  expect(shownLayers(layers, ["F.Cu", "gone"])).toEqual(["F.Cu", "In1.Cu"]);
});

it("offers the plan's own rails first, once each", () => {
  expect(
    railsOf([
      { id: "a", layer: "B.Cu", net: "VBUS" },
      { id: "b", layer: "B.Cu", rail: "GND" },
    ]).slice(0, 3),
  ).toEqual(["VBUS", "GND", "+3V3"]);
});

it("marks the steps to a verified plan", () => {
  expect(stepStates(0, "off")).toEqual(["ahead", "ahead", "ahead", "ahead"]);
  expect(stepStates(2, "blocked")).toEqual(["done", "blocked", "ahead", "ahead"]);
  expect(stepStates(3, "routing")).toEqual(["done", "done", "now", "ahead"]);
  expect(stepStates(4, "verified")).toEqual(["done", "done", "done", "done"]);
});

it("reads the panel out of plan.get's answer", () => {
  expect(panelOf({ panel: { revision: 3 } })).toEqual({ revision: 3 });
  expect(panelOf({ result: { panel: { revision: 4 } } })).toEqual({ revision: 4 });
  expect(panelOf(null)).toBeNull();
});
