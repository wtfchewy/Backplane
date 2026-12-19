import { expect, it } from "vite-plus/test";

import { plotFitBox, plotKeyOf } from "./cbor.ts";

const text = (value: string) => {
  const bytes = [...new TextEncoder().encode(value)];
  return bytes.length < 24
    ? [0x60 | bytes.length, ...bytes]
    : [0x79, bytes.length >> 8, bytes.length & 255, ...bytes];
};
const frame = (key: string) =>
  new Uint8Array([0xa3, 1, ...text("plot"), 0x18, 31, ...text(key), ...text("cs"), 0x80]);

it("reads a plot's key from the head of its frame", () => {
  expect(plotKeyOf(frame("0|/amp|"))).toBe("0|/amp|");
  const long = `0|/${"é".repeat(200)}|`;
  expect(plotKeyOf(frame(long))).toBe(long);
  expect(plotKeyOf(frame(long).subarray(0, 40))).toBeNull();
  expect(plotKeyOf(new TextEncoder().encode('{"t":"plot"}'))).toBeNull();
});

it("fits a board by its outline, not by a part parked away from it", () => {
  const edge = [0, 0, 100, 50] as [number, number, number, number];
  // a connector over the edge stays in view
  expect(plotFitBox({ box: [-10, 0, 100, 50], edge })).toEqual([-10, 0, 100, 50]);
  expect(plotFitBox({ box: [-10, 0, 900, 50], edge })).toEqual([-10, 0, 100, 50]);
  expect(plotFitBox({ box: [-400, -300, 100, 600], edge })).toEqual([0, 0, 100, 50]);
  // a schematic has no outline
  expect(plotFitBox({ box: [0, 0, 900, 50], edge: [9, 9, -9, -9] })).toEqual([0, 0, 900, 50]);
  expect(plotFitBox({ box: [0, 0, 900, 50], edge: [0, 0, 0, 0] })).toEqual([0, 0, 900, 50]);
});
