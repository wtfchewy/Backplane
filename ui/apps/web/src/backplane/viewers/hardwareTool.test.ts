import { describe, expect, it } from "vite-plus/test";

import { hardwareToolKind, isDesignChangeNotice } from "./hardwareTool";

describe("hardwareToolKind", () => {
  it("knows the hub's own tools, with or without their server's name", () => {
    expect(hardwareToolKind("kicad_edit")).toBe("board");
    expect(hardwareToolKind("mcp__backplane__viewer_render")).toBe("board");
    expect(hardwareToolKind("mcp__backplane__order_quote")).toBe("parts");
    expect(hardwareToolKind("mcp__freecad__execute_code")).toBe("model");
  });

  it("leaves every other tool alone", () => {
    for (const name of ["Read", "memory_zoom", "designate", "dashboard_list", "", null]) {
      expect(hardwareToolKind(name)).toBeNull();
    }
  });
});

it("knows the hub's own line for a saved design", () => {
  expect(isDesignChangeNotice("Design change · main.kicad_pcb")).toBe(true);
  expect(isDesignChangeNotice("Design changes are pending")).toBe(false);
});
