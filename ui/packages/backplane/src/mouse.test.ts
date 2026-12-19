import { describe, expect, it } from "vite-plus/test";

import { Mouse, mouseNavOf } from "./mouse.ts";

const PLAIN = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
const notch = (more = {}) => ({
  ...PLAIN,
  deltaX: 0,
  deltaY: 100,
  deltaMode: 0,
  wheelDeltaY: -120,
  ...more,
});
const fingers = (deltaX: number, deltaY: number, more = {}) => ({
  ...PLAIN,
  deltaX,
  deltaY,
  deltaMode: 0,
  wheelDeltaY: -3 * deltaY,
  ...more,
});

describe("the KiCad preset", () => {
  const flat = new Mouse("2d");
  const solid = new Mouse("3d");

  it("selects with the left button and pans with the others", () => {
    expect([0, 1, 2].map((button) => flat.drag(button, PLAIN))).toEqual(["none", "pan", "pan"]);
    expect(solid.drag(0, PLAIN)).toBe("rotate");
    expect(flat.selects(0, PLAIN)).toBe(true);
    expect(flat.selects(0, { ...PLAIN, shiftKey: true })).toBe(false);
    expect(flat.selects(2, PLAIN)).toBe(false);
  });

  it("zooms with a wheel, and pans with it while Shift or Control is held", () => {
    expect(flat.wheel(notch())).toEqual({ kind: "zoom", factor: 1.16 ** -1 });
    expect(flat.wheel(notch({ shiftKey: true }))).toEqual({ kind: "pan", dx: -0, dy: -40 });
    expect(flat.wheel(notch({ ctrlKey: true }))).toEqual({ kind: "pan", dx: -40, dy: -0 });
    expect(flat.wheel(notch({ altKey: true }))).toEqual({ kind: "none" });
  });

  it("pans a flat drawing with two fingers and zooms with a pinch", () => {
    expect(flat.wheel(fingers(3, 40))).toEqual({ kind: "pan", dx: -3, dy: -40 });
    expect(flat.wheel(fingers(0, -15, { ctrlKey: true }))).toEqual({ kind: "zoom", factor: 1.16 });
    expect(solid.wheel(fingers(0, -40))).toEqual({ kind: "zoom", factor: 1.16 });
  });
});

describe("changed bindings", () => {
  it("reads each change over its preset and leaves out what it does not know", () => {
    const mouse = new Mouse("2d", {
      "2d": "legacy;middle=zoom;left=rotate;select=right;wheel=pan",
    });
    expect(mouse.drag(0, PLAIN)).toBe("pan");
    expect(mouse.drag(1, PLAIN)).toBe("zoom");
    expect(mouse.selects(2, PLAIN)).toBe(true);
    expect(mouse.wheel(notch())).toEqual({ kind: "pan", dx: -0, dy: -40 });
    expect(new Mouse("3d", { "3d": "legacy" }).drag(0, { ...PLAIN, altKey: true })).toBe("roll");
  });

  it("turns the zoom and the scroll around", () => {
    const mouse = new Mouse("2d", { invert: "on", natural: "off" });
    expect(mouse.wheel(notch())).toEqual({ kind: "zoom", factor: 1.16 });
    expect(mouse.wheel(fingers(3, 40))).toEqual({ kind: "pan", dx: 3, dy: 40 });
  });

  it("can turn the pinch off", () => {
    const mouse = new Mouse("2d", { "2d": "kicad;pinch=off;scroll=wheel" });
    expect(mouse.wheel(fingers(0, 15, { ctrlKey: true }))).toEqual({ kind: "none" });
    expect(mouse.wheel(fingers(0, -40))).toEqual({ kind: "zoom", factor: 1.16 });
  });
});

it("goes back and forward unless told otherwise", () => {
  expect(
    [undefined, "", "threads", "off", "x"].map((nav) => mouseNavOf({ nav: nav ?? "" })),
  ).toEqual(["history", "history", "threads", "off", "history"]);
});
