import { expect, it } from "vite-plus/test";

import {
  badgeOf,
  dollars,
  findLines,
  groupFindings,
  needsWork,
  packageOf,
  placeOf,
  refsText,
  searchPackageOf,
  shortCount,
  sparkline,
  webSource,
  type BomLine,
  type Finding,
} from "./model.ts";

const line = (over: Partial<BomLine>): BomLine => ({
  id: "1",
  refs: ["R1"],
  qty: 1,
  value: "10k",
  footprint: "Resistor_SMD:R_0603_1608Metric",
  mpn: "",
  mfr: "",
  fab: "",
  dnp: false,
  ...over,
});
const finding = (over: Partial<Finding>): Finding => ({
  id: "a",
  source: "drc",
  severity: "error",
  rule: "clearance",
  title: "Too close",
  ...over,
});

it("counts a panel's badge only when it has something", () => {
  expect(badgeOf({ badge: { n: 0, tone: "warn" } })).toBeNull();
  expect(badgeOf(undefined)).toBeNull();
  expect(badgeOf({ badge: { n: 7, tone: "bad" } })).toEqual({ text: "7", tone: "bad" });
  expect(badgeOf({ badge: { n: 120, tone: "accent" } })).toEqual({ text: "99+", tone: "warn" });
});

it("shortens references, counts and prices", () => {
  expect(refsText(["R1", "R2"])).toBe("R1, R2");
  expect(refsText(["C10", "C11", "C12", "C13"], 12)).toBe("C10, C11 +2");
  expect([999, 12_400, 1_060_770].map(shortCount)).toEqual(["999", "12k", "1.1M"]);
  expect([2.5, 0.1, 0.0123].map(dollars)).toEqual(["$2.50", "$0.10", "$0.0123"]);
});

it("names a footprint's package, and searches by it only when it is a real one", () => {
  expect(packageOf("Resistor_SMD:R_0603_1608Metric")).toBe("0603");
  expect(packageOf("Package_SO:SOIC-8_3.9x4.9mm")).toBe("SOIC-8");
  expect(searchPackageOf("Valve:Valve_ECC-83-1")).toBe("");
});

it("groups findings by rule and severity in the order they came", () => {
  const groups = groupFindings([
    finding({ id: "a" }),
    finding({ id: "b", severity: "warning" }),
    finding({ id: "c" }),
  ]);
  expect(groups.map((group) => group.findings.map(({ id }) => id))).toEqual([["a", "c"], ["b"]]);
});

it("looks at a finding's parts on the board, not at a zone's own point", () => {
  const anchors = [
    { doc: "pcb", text: "Pad", reference: "R1", x: 10, y: 20 },
    { doc: "pcb", text: "Zone", x: 500, y: 500 },
  ] as const;
  expect(placeOf(finding({ anchors }))).toEqual({
    view: "board",
    refs: ["R1"],
    box: [4, 14, 16, 26],
  });
  expect(placeOf(finding({ anchors: [{ doc: "sch", text: "Pin", reference: "U1" }] }))).toEqual({
    view: "schematic",
    refs: ["U1"],
    box: null,
  });
  expect(placeOf(finding({ anchors: [{ doc: "file", text: "x.kicad_pcb" }] }))).toBeNull();
});

it("finds lines by every word, and the ones that stop an order", () => {
  const lines = [
    line({ id: "1" }),
    line({ id: "2", refs: ["U1"], value: "LM358", mpn: "LM358DR" }),
  ];
  expect(findLines(lines, "lm358 u1").map(({ id }) => id)).toEqual(["2"]);
  expect(needsWork(lines[0]!)).toBe(true);
  expect(needsWork(lines[1]!)).toBe(false);
  expect(needsWork(line({ dnp: true }))).toBe(false);
  expect(needsWork(line({ mpn: "X", stock: { status: "out" } }))).toBe(true);
});

it("draws a flat history in the middle and links only to https", () => {
  expect(
    sparkline(
      [
        [0, 5],
        [1, 5],
      ],
      10,
      4,
    ),
  ).toBe("M0.0 2.0 L10.0 2.0");
  expect(webSource({ source: "javascript:alert(1)" })).toBeNull();
  expect(webSource({ source: "https://example.com/limits" })).toBe("https://example.com/limits");
});
