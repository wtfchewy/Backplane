import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { selectActiveRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import "../host";
import { firstDrawing, openFirstDrawing } from "./defaultDrawing";

const ref = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("t1"));
const shown = () => selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, ref);

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  useRightPanelStore.setState({ byThreadKey: {} });
  return () => vi.unstubAllGlobals();
});

describe("firstDrawing", () => {
  it("is the board, or the model of a project with no board", () => {
    expect(firstDrawing(["board", "schematic", "checks"])).toBe("board");
    expect(firstDrawing(["mech"])).toBe("mech");
    expect(firstDrawing([])).toBeNull();
  });
});

describe("openFirstDrawing", () => {
  it("opens the board beside a thread once", () => {
    openFirstDrawing(ref, ["board", "schematic"]);
    expect(shown()).toMatchObject({ kind: "hardware", view: "board" });
    useRightPanelStore.getState().closeAllSurfaces(ref);
    openFirstDrawing(ref, ["board", "schematic"]);
    expect(shown()).toBeNull();
  });

  it("waits for a project's first drawing", () => {
    openFirstDrawing(ref, []);
    expect(shown()).toBeNull();
    openFirstDrawing(ref, ["mech"]);
    expect(shown()).toMatchObject({ view: "mech" });
  });

  it("leaves a panel someone arranged as it is", () => {
    useRightPanelStore.getState().open(ref, "files");
    openFirstDrawing(ref, ["board"]);
    expect(useRightPanelStore.getState().byThreadKey[scopedThreadKey(ref)]?.surfaces).toMatchObject(
      [{ kind: "files" }],
    );
  });
});
