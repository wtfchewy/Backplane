import type { DrawingEvents } from "@t3tools/backplane/hardware/viewer";
import { describe, expect, it, vi } from "vite-plus/test";

import { paletteOf, phoneEngine, type DrawingHandle } from "./phoneEngine";

const done = () => vi.fn(() => Promise.resolve());

function made(open = false) {
  const view = {
    draw: done(),
    showKept: done(),
    setGround: done(),
    setPalette: done(),
    setLayers: done(),
    setLook: done(),
    light: done(),
    zoomTo: done(),
    zoomToLit: done(),
    fit: done(),
    lookFrom: done(),
  } satisfies DrawingHandle;
  const on = {
    onPlot: vi.fn(),
    onModel: vi.fn(),
    onStatus: vi.fn(),
    onFailure: vi.fn(),
    onPick: vi.fn(),
    onMenu: vi.fn(),
    onOpen: vi.fn(() => open),
    onUserMove: vi.fn(),
    onDraw: vi.fn(),
  } satisfies DrawingEvents;
  const engine = phoneEngine({
    view,
    on,
    store: { keptPieces: () => [], keptModel: () => Promise.resolve("") },
    hub: 1,
    source: () => "t1|3d|",
    words: { parts: (count, of) => `${count}/${of}`, pieces: "pieces", model: "model" },
    onBodies: vi.fn(),
  });
  return { view, on, engine };
}

describe("phoneEngine", () => {
  it("leaves a comparison's marks in the hub's colours and gives the rest the theme's", () => {
    const board = paletteOf(false, "0|board");
    const compared = paletteOf(false, "8|board");
    expect(board.rgb[12]).toBeGreaterThanOrEqual(0);
    expect(compared.rgb[26]).toBe(-1);
    expect(compared.alpha[26]).toBeGreaterThan(1);
    expect(compared.alpha[12]).toBeCloseTo(board.alpha[12]! / 3);
  });

  it("opens a sheet before it picks, and says when nothing was pressed", () => {
    const sheet = made(true);
    sheet.engine.heard.onPick({ at: 2, idx: 3, x: 1, y: 4 });
    expect(sheet.on.onPick).not.toHaveBeenCalled();
    const empty = made();
    empty.engine.heard.onPick({ at: -1, idx: -1, x: 1, y: 4 });
    expect(empty.on.onPick).toHaveBeenCalledWith(null, [1, 4]);
  });

  it("reads the layers of a plot, and repaints it when the theme changes", () => {
    const { view, on, engine } = made();
    engine.heard.onPlot({ key: "0|b", note: "", warn: false, layers: [0, 0xff0000, 2, 0x00ff00] });
    expect([...on.onPlot.mock.calls[0]![0].layers]).toEqual([
      [0, 0xff0000],
      [2, 0x00ff00],
    ]);
    engine.setTheme(true, [255, 254, 253]);
    expect(view.setGround).toHaveBeenCalledWith(0xfffefd, 0xf5f6f8, 0xe1e4e9);
    expect(view.setPalette).toHaveBeenCalledWith(paletteOf(true, "0|b"));
  });

  it("says how many parts of a model are in until the last one", () => {
    const { on, engine } = made();
    engine.heard.onParts({ done: 1, of: 3 });
    expect(on.onStatus).toHaveBeenLastCalledWith("1/3", true);
    engine.heard.onParts({ done: 3, of: 3 });
    expect(on.onStatus).toHaveBeenLastCalledWith("", false);
  });
});
