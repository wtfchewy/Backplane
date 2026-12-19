/** The words and groupings of the design panels. What is in them, and in what order, is the hub's. */

export type Tone = "ok" | "warn" | "bad" | "quiet";

export interface PanelBadge {
  readonly n?: number;
  readonly tone?: string;
}

const MILLION = 1_000_000;

/** A panel's count for a tab or a row, or null when there is nothing to say. */
export function badgeOf(value: unknown): { readonly text: string; readonly tone: Tone } | null {
  const badge = (value as { readonly badge?: PanelBadge } | null | undefined)?.badge;
  const count = badge?.n ?? 0;
  if (count <= 0) return null;
  return { text: count > 99 ? "99+" : String(count), tone: badge?.tone === "bad" ? "bad" : "warn" };
}

/** "C2, C4, C37 +1": the references that fit in `max` characters, and how many more there are. */
export function refsText(refs: ReadonlyArray<string>, max = 28): string {
  const whole = refs.join(", ");
  if (whole.length <= max) return whole;
  let shown = 1;
  while (shown < refs.length) {
    const text = refs.slice(0, shown + 1).join(", ");
    if (`${text} +${refs.length - shown - 1}`.length > max) break;
    shown++;
  }
  return `${refs.slice(0, shown).join(", ")} +${refs.length - shown}`;
}

/** 1060770 is "1.1M", 12400 is "12k". */
export function shortCount(count: number): string {
  const short = (value: number, unit: string) =>
    `${value < 10 ? value.toFixed(1).replace(/\.0$/u, "") : Math.round(value)}${unit}`;
  if (count < 1000) return String(Math.round(count));
  return count < MILLION ? short(count / 1000, "k") : short(count / MILLION, "M");
}

/** Cents, or as many digits as a part that costs less than one needs. */
export function dollars(value: number): string {
  if (value >= 1) return `$${value.toFixed(2)}`;
  const digits = value.toFixed(4).replace(/0+$/u, "").split(".")[1]?.length ?? 0;
  return `$${value.toFixed(Math.max(2, digits))}`;
}

export const dayOf = (seconds: number): string =>
  new Date(seconds * 1000).toISOString().slice(0, 10);

const SIZES = /^(0201|0402|0603|0805|1206|1210|1812|2010|2512)$/u;
const CHIP =
  /^(QFN|DFN|SOT|SOIC|SOP|SSOP|TSSOP|MSOP|QFP|LQFP|TQFP|BGA|WLCSP|SOD|TO|SON|LGA)(-\d+)?/u;

/** A footprint as people say it: "0603" for `Resistor_SMD:R_0603_1608Metric`. */
export function packageOf(footprint: string): string {
  const parts = footprint.slice(footprint.indexOf(":") + 1).split("_");
  return (
    parts.find((part) => SIZES.test(part)) ??
    CHIP.exec(parts[0] ?? "")?.[0] ??
    parts.slice(0, 2).join("_")
  );
}

/** The package a parts search can be narrowed to, or "" when the footprint names none. */
export function searchPackageOf(footprint: string): string {
  const name = packageOf(footprint);
  return SIZES.test(name) || CHIP.test(name) ? name : "";
}

// Checks

export interface CheckAnchor {
  readonly doc: "pcb" | "sch" | "file";
  readonly text: string;
  readonly reference?: string;
  readonly x?: number;
  readonly y?: number;
}

export interface Finding {
  readonly id: string;
  readonly source: string;
  readonly severity: string;
  readonly rule: string;
  readonly title: string;
  readonly detail?: string;
  readonly fix?: string;
  readonly anchors?: ReadonlyArray<CheckAnchor>;
}

export interface CheckRun {
  readonly state: string;
  readonly reason?: string;
  readonly counts?: {
    readonly error?: number;
    readonly warning?: number;
    readonly excluded?: number;
  };
  readonly at?: number | null;
  readonly unsaved?: boolean;
  readonly note?: string;
  readonly full?: boolean;
}

export interface ChecksValue {
  readonly drc?: CheckRun | null;
  readonly erc?: CheckRun | null;
  readonly sources?: Readonly<
    Record<string, CheckRun & { readonly label?: string; readonly judged?: boolean }>
  >;
  readonly order?: ReadonlyArray<string>;
  readonly chip?: string;
  readonly total?: number;
}

export interface FindingGroup {
  readonly key: string;
  readonly source: string;
  readonly rule: string;
  readonly severity: string;
  readonly findings: ReadonlyArray<Finding>;
}

/** Findings under one heading for each rule, in the hub's order. */
export function groupFindings(findings: ReadonlyArray<Finding>): ReadonlyArray<FindingGroup> {
  const groups = new Map<string, FindingGroup & { readonly findings: Array<Finding> }>();
  for (const finding of findings) {
    const { source, rule, severity } = finding;
    const key = `${source}:${rule}:${severity}`;
    const group = groups.get(key) ?? { key, source, rule, severity, findings: [] };
    group.findings.push(finding);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export const severityTone = (severity: string): Tone =>
  severity === "error" ? "bad" : severity === "warning" ? "warn" : "quiet";

const AROUND_MM = 6;

/** Where to look for a finding: the document it is in, its parts, and a box around its places. */
export function placeOf(finding: Finding): {
  readonly view: "board" | "schematic";
  readonly refs: ReadonlyArray<string>;
  readonly box: readonly [number, number, number, number] | null;
} | null {
  const anchors = finding.anchors ?? [];
  const doc = anchors.find((anchor) => anchor.doc !== "file")?.doc;
  if (doc === undefined) return null;
  const here = anchors.filter((anchor) => anchor.doc === doc);
  const refs = [...new Set(here.flatMap(({ reference }) => (reference ? [reference] : [])))];
  // A zone's own point can be anywhere in it, so it only counts when no part is named.
  const exact = here.filter((anchor) => refs.length === 0 || anchor.reference);
  const points = exact.flatMap(({ x, y }) =>
    x === undefined || y === undefined ? [] : [{ x, y }],
  );
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  if (points.length === 0 && refs.length === 0) return null;
  return {
    view: doc === "sch" ? "schematic" : "board",
    refs,
    box:
      points.length === 0 || doc === "sch"
        ? null
        : [
            Math.min(...xs) - AROUND_MM,
            Math.min(...ys) - AROUND_MM,
            Math.max(...xs) + AROUND_MM,
            Math.max(...ys) + AROUND_MM,
          ],
  };
}

// Bill of materials

export interface BomStock {
  readonly status?: string;
  readonly stock?: number;
  readonly need?: number;
  readonly price?: number;
  readonly class?: string;
  readonly fab?: string;
  readonly why?: string;
}

export interface BomLine {
  readonly id: string;
  readonly refs: ReadonlyArray<string>;
  readonly qty: number;
  readonly value: string;
  readonly footprint: string;
  readonly mpn: string;
  readonly mfr: string;
  readonly fab: string;
  readonly dnp: boolean;
  readonly stock?: BomStock;
  readonly lifecycle?: { readonly status?: string; readonly words?: string };
}

export interface BomValue {
  readonly source?: string;
  readonly parts?: number;
  readonly more?: number;
  readonly boards?: number;
  readonly lookups?: number;
  readonly priced?: number;
  readonly checking?: number;
  readonly cost?: number;
  readonly paused?: boolean;
  readonly stock_note?: string;
  readonly lines?: ReadonlyArray<BomLine>;
  readonly readiness?: {
    readonly total?: number;
    readonly in_stock?: number;
    readonly issues?: number;
    readonly unassigned?: number;
    readonly missing_mpn?: number;
    readonly extended?: number;
    readonly extended_fee_est?: number;
    readonly ready?: boolean;
  };
}

export interface FabPart {
  readonly fab?: string;
  readonly model?: string;
  readonly mfr?: string;
  readonly package?: string;
  readonly stock?: number;
  readonly class?: string;
  readonly price?: number;
}

export interface BomEditReply {
  readonly via?: string;
  readonly changed?: number;
  readonly was?: string;
}

/** Whether an edit was refused because the computer has KiCad's own build, or none. */
export const needsBackplaneKicad = (error: unknown): boolean =>
  error instanceof Error && error.message.includes("KiCad IPC unavailable");

/** The fab's number of a line's part: what the stock check found, else what the symbol says. */
export const fabNumberOf = (line: BomLine): string => line.stock?.fab || line.fab;

/** Lines whose references, value, footprint or part numbers have every word of `query`. */
export function findLines(lines: ReadonlyArray<BomLine>, query: string): ReadonlyArray<BomLine> {
  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return lines;
  return lines.filter((line) => {
    const text = [...line.refs, line.value, line.footprint, line.mpn, line.mfr, line.fab]
      .join(" ")
      .toLowerCase();
    return words.every((word) => (word === "dnp" && line.dnp) || text.includes(word));
  });
}

/** Whether a line keeps the board from being ordered as it is. */
export function needsWork(line: BomLine): boolean {
  if (line.dnp) return false;
  if (!line.mpn && !fabNumberOf(line)) return true;
  return line.stock?.status === "out" || line.stock?.status === "unknown";
}

/** What to search a fab's catalogue for, for a line. */
export const catalogQueryOf = (line: BomLine): string =>
  line.mpn || fabNumberOf(line) || line.value;

/** A line for an agent to read. */
export function describeLine(line: BomLine): string {
  return [
    ["Refs", line.refs.join(", ")],
    ["Value", line.value],
    ["Footprint", line.footprint],
    ["Manufacturer", line.mfr],
    ["MPN", line.mpn],
    ["Fab part number", fabNumberOf(line)],
  ]
    .filter(([, text]) => text)
    .map(([name, text]) => `${name}: ${text}`)
    .join("\n");
}

// Lifecycle

export interface LifePart {
  readonly key: string;
  readonly refs?: ReadonlyArray<string>;
  readonly mpn?: string;
  readonly lifecycle?: string;
  readonly stock?: number;
  readonly price?: number;
}

export interface LifeValue {
  readonly counts?: Readonly<Record<"active" | "nrnd" | "eol" | "unknown", number>>;
  readonly samples?: number;
  readonly since?: number | null;
  readonly boards?: number;
  readonly parts?: ReadonlyArray<LifePart>;
  readonly bom?: {
    readonly cost?: ReadonlyArray<readonly [number, number]>;
    readonly instock?: ReadonlyArray<readonly [number, number]>;
    readonly lines?: number;
  };
}

export interface LifeSample {
  readonly at?: number;
  readonly stock?: number;
  readonly price?: number;
}

/** An SVG path through `points`, filling a box of `width` by `height` from its lowest value up. */
export function sparkline(
  points: ReadonlyArray<readonly [number, number]>,
  width: number,
  height: number,
): string {
  if (points.length === 0) return "";
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const at = (value: number, low: number, high: number, size: number) =>
    high === low ? size / 2 : ((value - low) / (high - low)) * size;
  return points
    .map(([x, y], index) => {
      const left = at(x, x0, x1, width).toFixed(1);
      const top = (height - at(y, y0, y1, height)).toFixed(1);
      return `${index === 0 ? "M" : "L"}${left} ${top}`;
    })
    .join(" ");
}

// Fab

export interface FabLimitSide {
  readonly text?: string;
  readonly source?: string;
  readonly fetched?: string;
  readonly confidence?: string;
  readonly note?: string;
}

export interface FabValue {
  readonly error?: string;
  readonly fab?: string;
  readonly rev?: number;
  readonly updated?: string;
  readonly board?: string;
  readonly tier?: string;
  readonly review?: {
    readonly running?: boolean;
    readonly at?: number | null;
    readonly scope?: string;
    readonly judge?: string;
    readonly counts?: {
      readonly error?: number;
      readonly warning?: number;
      readonly info?: number;
    };
  };
  readonly drc?: { readonly state?: string; readonly file?: string };
  readonly conflicts?: ReadonlyArray<string>;
  readonly suggestions?: ReadonlyArray<{
    readonly key: string;
    readonly label?: string;
    readonly project?: number;
    readonly fab?: number;
  }>;
  readonly stackup?: {
    readonly chosen?: string | null;
    readonly by?: string | null;
    readonly why?: string | null;
    readonly outer_50_mm?: number | null;
  };
  readonly changed?: ReadonlyArray<string>;
  readonly limits?: ReadonlyArray<{
    readonly key: string;
    readonly label: string;
    readonly free?: FabLimitSide | null;
    readonly extra?: FabLimitSide | null;
    readonly changed?: boolean;
    readonly inherited?: boolean;
  }>;
}

const WEB = /^https:\/\//u;
export const webSource = (side: FabLimitSide | null | undefined): string | null =>
  side?.source && WEB.test(side.source) ? side.source : null;
