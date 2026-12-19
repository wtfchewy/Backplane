import { expect, it } from "vite-plus/test";

import { normalOnDisplay, readBounds, restorable } from "./bounds.ts";

const left = { x: 0, y: 0, width: 1000, height: 800 };
const right = { x: 1000, y: 0, width: 2000, height: 1200 };

it("goes back to a saved place only while a display shows all of it", () => {
  const saved = { x: 1100, y: 50, width: 900, height: 700 };
  expect(restorable(saved, [left, right])).toBe(saved);
  expect(restorable(saved, [left])).toBeNull();
  expect(restorable({ ...left, x: -1 }, [left])).not.toBeNull();
  expect(restorable(null, [left])).toBeNull();
});

it("refuses a saved place that is damaged or too small", () => {
  expect(readBounds({ x: 0, y: 0, width: 100, height: 100 })).toBeNull();
  expect(readBounds({ x: 0, y: "0", width: 900, height: 700 })).toBeNull();
  expect(readBounds(null)).toBeNull();
});

it("brings a maximized window's normal place to the display the window is on", () => {
  expect(
    normalOnDisplay({ x: 100, y: 100, width: 800, height: 600 }, right, [left, right]),
  ).toEqual({ x: 1100, y: 100, width: 800, height: 600 });
});
