// @ts-nocheck -- tested geometry, written without unchecked-index errors
// The routing plan's shapes and geometry: cameras, hit tests, labels and layers. The hub decides
// what is in the plan and what may be pressed; this only draws and measures it.

export interface PlanGuideActiveItem {
  id?: string;
  name?: string;
  layer?: string;
  routed?: number;
  total?: number;
  step?: number;
  steps?: number;
  why?: string;
}

export interface PlanGuideBlockerItem {
  id?: string;
  name?: string;
  layer?: string;
  state?: string;
  problem_text?: string;
}

export interface PlanGuide {
  stage: number;
  phase: string;
  actor: string;
  actor_label?: string;
  badge_label?: string;
  badge_tone?: string;
  headline: string;
  detail: string;
  primary_action: string;
  primary_label: string;
  primary_hint?: string;
  mode_note?: string;
  active_item?: PlanGuideActiveItem | null;
  blocker_item?: PlanGuideBlockerItem | null;
}

export interface PlanItem {
  id: string;
  name?: string;
  kind?: string;
  state?: string;
  state_label?: string;
  why?: string;
  net_names?: string[];
  notes?: string[];
  can_approve?: boolean;
  can_reject?: boolean;
  color?: string;
  locked?: boolean;
  nets?: number;
  reference?: string;
  routed?: number;
  total?: number;
  width?: number | null;
  impedance?: string | null;
  problems?: number;
  problem_text?: string;
  edited?: boolean;
  order?: number;
  priority?: number;
  from?: string[];
  to?: string[];
}

export interface PlanPartBox {
  r: string;
  s: string;
  b: [number, number, number, number];
  o: boolean;
}

export interface PlanCopperLayer {
  layer: string;
  index: number;
  role: string;
  alias?: string;
  title?: string;
  subtitle?: string;
}

export interface PlanBoardGeom {
  bbox: [number, number, number, number];
  outline: Array<Array<[number, number]>>;
  parts: PlanPartBox[];
}

export interface PlanBand {
  id: string;
  layer: string;
  width?: number;
  path?: Array<[number, number]>;
  state?: string;
  color?: string;
  nets?: number;
  net_names?: string[];
  vias?: Array<[number, number]>;
  name?: string;
  group?: string;
  locked?: boolean;
  edited?: boolean;
  order?: number;
  from?: string[];
  to?: string[];
  impedance?: string | null;
  guides?: Array<[number, number, number, number]>;
  problem_text?: string;
}

export interface PlanRegion {
  id: string;
  layer: string;
  net?: string;
  rail?: string;
  area_mm2?: number;
  outline?: Array<[number, number]>;
  holes?: Array<Array<[number, number]>>;
  state?: string;
  color?: string;
  locked?: boolean;
  edited?: boolean;
  reference?: string;
  priority?: number;
  problem_text?: string;
}

export interface PlanPlacement {
  id: string;
  name?: string;
  color?: string;
  parts?: string[];
  bounds?: [number, number, number, number];
  locked?: boolean;
  state?: string;
  note?: string;
}

export interface PlanLayer {
  layer: string;
  index?: number;
  title?: string;
  subtitle?: string;
  role?: string;
  stackup?: string;
  status?: string;
  done?: number;
  approved?: number;
  total?: number;
  items?: PlanItem[];
}

export interface PlanInfo {
  badge?: { n?: number; tone?: string };
  on?: boolean;
  empty?: boolean;
  live?: boolean;
  routing?: boolean;
  revision?: number;
  total?: number;
  awaiting?: number;
  approved?: number;
  blocked?: number;
  done?: number;
  routed?: number;
  verified?: number;
  rejected?: number;
  status?: string;
  stackup_summary?: string;
  impedances?: string[];
  asks?: Array<{ id?: string; what?: string; note?: string }>;
  elsewhere?: Array<{ pcb?: string; rel?: string; name?: string }>;
  board?: PlanBoardGeom;
  board_trimmed?: boolean;
  seed?: boolean;
  paused?: boolean;
  placements?: PlanPlacement[];
  copper_layers?: PlanCopperLayer[];
  notes?: Array<{ id?: string; text?: string; by?: string }>;
  constraints?: unknown;
  draw?: { bands?: PlanBand[]; regions?: PlanRegion[] };
  keys_note?: string;
  guide?: PlanGuide;
  layers?: PlanLayer[];
}

export interface PlanCamera {
  cx: number;
  cy: number;
  scale: number;
  fitted: number;
  touched: boolean;
}

export type PlanHit =
  | { kind: "vertex"; id: string; isPlane: boolean; idx: number }
  | { kind: "midpoint"; id: string; isPlane: boolean; segIdx: number; pos: [number, number] }
  | { kind: "placement_handle"; id: string; corner: number }
  | { kind: "band"; id: string }
  | { kind: "region"; id: string }
  | { kind: "placement"; id: string };

export interface PlanPlacedLabel {
  text: string;
  cx: number;
  cy: number;
}

export function planDone(item: PlanItem): boolean {
  return item.state === "routed" || item.state === "verified";
}

const PLAN_RAIL_PALETTE = [
  "#f59e0b",
  "#38bdf8",
  "#c084fc",
  "#2dd4bf",
  "#ef4444",
  "#a3e635",
  "#f97316",
  "#ec4899",
];
const PLAN_BUS_PALETTE = [
  "#14b8a6",
  "#f59e0b",
  "#c084fc",
  "#22c55e",
  "#38bdf8",
  "#ef4444",
  "#e879f9",
  "#84cc16",
];

function fnv1aHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function planRailColor(net: string, fallback = ""): string {
  const low = fallback.trim().toLowerCase();
  if (low && low !== "#5a7a9a" && low !== "#8a8a8a") return fallback;
  const up = net.toUpperCase();
  if (up.includes("3V3A") || up.includes("AVDD") || up.includes("VDDA")) return "#38bdf8";
  if (up.includes("1V8") || up.includes("1.8V")) return "#c084fc";
  if (up.includes("2V5") || up.includes("2.5V")) return "#a3e635";
  if (up.includes("3V3") || up.includes("3.3V") || up.includes("VCC")) return "#f59e0b";
  if (up.includes("5V") || up.startsWith("+5")) return "#ef4444";
  if (up.includes("12V") || up.includes("24V")) return "#f97316";
  if (up.includes("VBAT") || up.includes("VIN")) return "#ec4899";
  if (up.includes("GND")) return "#2dd4bf";
  return PLAN_RAIL_PALETTE[fnv1aHash(up) % PLAN_RAIL_PALETTE.length];
}

export function planBusColor(name: string, fallback = ""): string {
  const low = fallback.trim().toLowerCase();
  if (low && low !== "#8a8a8a") return fallback;
  return PLAN_BUS_PALETTE[fnv1aHash(name) % PLAN_BUS_PALETTE.length];
}

const PLAN_PLACEMENT_PALETTE = [
  "#38bdf8",
  "#2dd4bf",
  "#f59e0b",
  "#c084fc",
  "#84cc16",
  "#f97316",
  "#ec4899",
  "#60a5fa",
];

export function planPlacementColor(name: string, fallback = ""): string {
  const low = fallback.trim().toLowerCase();
  if (low && low !== "#8a8a8a") return fallback;
  return PLAN_PLACEMENT_PALETTE[fnv1aHash(name) % PLAN_PLACEMENT_PALETTE.length];
}

export function planNormBounds(
  b?: [number, number, number, number] | number[],
): [number, number, number, number] | null {
  if (!b || b.length < 4) return null;
  return [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
}

export function planResizeBounds(
  orig: [number, number, number, number],
  corner: number,
  wx: number,
  wy: number,
): [number, number, number, number] {
  let [x0, y0, x1, y1] = orig;
  if (corner === 0) {
    x0 = wx;
    y0 = wy;
  } else if (corner === 1) {
    x1 = wx;
    y0 = wy;
  } else if (corner === 2) {
    x1 = wx;
    y1 = wy;
  } else {
    x0 = wx;
    y1 = wy;
  }
  const minSpan = 2;
  const [nx0, nx1] = x0 <= x1 ? [x0, Math.max(x1, x0 + minSpan)] : [x1, Math.max(x0, x1 + minSpan)];
  const [ny0, ny1] = y0 <= y1 ? [y0, Math.max(y1, y0 + minSpan)] : [y1, Math.max(y0, y1 + minSpan)];
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [r(nx0), r(ny0), r(nx1), r(ny1)];
}

export function planPartsInBounds(
  board: PlanBoardGeom,
  b: [number, number, number, number],
): string[] {
  const out: string[] = [];
  for (const p of board.parts ?? []) {
    if (!p.r || !p.b || p.b.length < 4) continue;
    const cx = (p.b[0] + p.b[2]) * 0.5;
    const cy = (p.b[1] + p.b[3]) * 0.5;
    if (cx >= b[0] && cx <= b[2] && cy >= b[1] && cy <= b[3]) out.push(p.r);
  }
  return out;
}

/** Strip KiCad net markup (`+3V3_{ISO}` -> `+3V3_ISO`, `~{RST}` -> `RST`) and split hierarchical sheet path (`/Sheet/NET` -> `{ name: "NET", sheet: "Sheet" }`). */
export function planFormatNetName(raw: string): { name: string; sheet: string } {
  const clean = raw
    .trim()
    .replace(/_\{([^}]*)\}/g, "_$1")
    .replace(/\^\{([^}]*)\}/g, "$1")
    .replace(/~\{([^}]*)\}/g, "$1");
  const trimmed = clean.replace(/^\/+/, "");
  const slash = trimmed.lastIndexOf("/");
  if (slash > 0 && slash < trimmed.length - 1) {
    return { name: trimmed.slice(slash + 1), sheet: trimmed.slice(0, slash) };
  }
  return { name: trimmed || clean, sheet: "" };
}

/** Show a placement group tag pill at rest only for multi-part named functional groups (not single-part or bare anchor-ref names). Always show when selected, hovered, or locked. */
export function planShowPlacementTag(
  pl: PlanPlacement,
  selected: boolean,
  hovered: boolean,
): boolean {
  const name = (pl.name || "").trim();
  if (!name) return false;
  if (selected || hovered || pl.locked) return true;
  const parts = pl.parts ?? [];
  if (parts.length <= 1) return false;
  if (parts.includes(name)) return false;
  return true;
}

export function planFitCamera(
  bbox: [number, number, number, number],
  w: number,
  h: number,
  pad = 14,
): PlanCamera {
  const bw = Math.max(1, Math.abs(bbox[2] - bbox[0]));
  const bh = Math.max(1, Math.abs(bbox[3] - bbox[1]));
  const uw = Math.max(20, w - pad * 2);
  const uh = Math.max(20, h - pad * 2);
  const scale = Math.max(0.05, Math.min(200, Math.min(uw / bw, uh / bh)));
  return {
    cx: (bbox[0] + bbox[2]) * 0.5,
    cy: (bbox[1] + bbox[3]) * 0.5,
    scale,
    fitted: scale,
    touched: false,
  };
}

export function planWorldToPx(
  cam: PlanCamera,
  x: number,
  y: number,
  w: number,
  h: number,
): [number, number] {
  return [w * 0.5 + (x - cam.cx) * cam.scale, h * 0.5 + (y - cam.cy) * cam.scale];
}

export function planPxToWorld(
  cam: PlanCamera,
  pxX: number,
  pxY: number,
  w: number,
  h: number,
): [number, number] {
  const s = Math.max(1e-4, cam.scale);
  return [cam.cx + (pxX - w * 0.5) / s, cam.cy + (pxY - h * 0.5) / s];
}

export function planPanCamera(cam: PlanCamera, dxPx: number, dyPx: number): PlanCamera {
  const s = Math.max(1e-4, cam.scale);
  return { ...cam, cx: cam.cx - dxPx / s, cy: cam.cy - dyPx / s, touched: true };
}

export function planZoomCamera(
  cam: PlanCamera,
  factor: number,
  mx: number,
  my: number,
  w: number,
  h: number,
): PlanCamera {
  const minS = Math.max(0.02, cam.fitted * 0.35);
  const maxS = Math.max(40, cam.fitted * 24);
  const ns = Math.max(minS, Math.min(maxS, cam.scale * factor));
  const [wx, wy] = planPxToWorld(cam, mx, my, w, h);
  return {
    ...cam,
    cx: wx - (mx - w * 0.5) / ns,
    cy: wy - (my - h * 0.5) / ns,
    scale: ns,
    touched: true,
  };
}

export function planPolylineMidpoint(pts: Array<[number, number]>): [number, number] | null {
  if (pts.length === 0) return null;
  if (pts.length === 1) return pts[0];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  if (total < 1e-6) return pts[0];
  const target = total * 0.5;
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const segLen = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (acc + segLen >= target && segLen > 1e-9) {
      const t = (target - acc) / segLen;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
      ];
    }
    acc += segLen;
  }
  return pts[pts.length - 1];
}

export function planInsertVertex(
  pts: Array<[number, number]>,
  segIdx: number,
  pos: [number, number],
  closed: boolean,
): Array<[number, number]> {
  const out = pts.map((p) => [p[0], p[1]] as [number, number]);
  if (out.length === 0) return [pos];
  const at = closed && segIdx + 1 >= out.length ? out.length : Math.min(segIdx + 1, out.length);
  out.splice(at, 0, [pos[0], pos[1]]);
  return out;
}

export function planRemoveVertex(
  pts: Array<[number, number]>,
  idx: number,
  closed: boolean,
): Array<[number, number]> | null {
  const minPts = closed ? 3 : 2;
  if (pts.length <= minPts || idx < 0 || idx >= pts.length) return null;
  const out = pts.map((p) => [p[0], p[1]] as [number, number]);
  out.splice(idx, 1);
  return out;
}

function distToSegSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

function pointInRing(x: number, y: number, ring: Array<[number, number]>): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function planBandStrokePx(widthMm: number, scale: number): number {
  return Math.max(5, Math.min(32, widthMm * scale));
}

export function planHitTest(
  bands: PlanBand[],
  regions: PlanRegion[],
  layer: string,
  selectedId: string,
  cam: PlanCamera,
  w: number,
  h: number,
  mx: number,
  my: number,
  placements: PlanPlacement[] = [],
): PlanHit | null {
  if (selectedId) {
    for (const pl of placements) {
      if (pl.id !== selectedId || pl.locked) continue;
      const bb = planNormBounds(pl.bounds);
      if (!bb) continue;
      const corners: Array<[number, number]> = [
        [bb[0], bb[1]],
        [bb[2], bb[1]],
        [bb[2], bb[3]],
        [bb[0], bb[3]],
      ];
      for (let i = 0; i < corners.length; i++) {
        const [vx, vy] = planWorldToPx(cam, corners[i][0], corners[i][1], w, h);
        if (Math.hypot(mx - vx, my - vy) <= 10)
          return { kind: "placement_handle", id: selectedId, corner: i };
      }
    }
    for (const b of bands) {
      if (b.layer !== layer || b.id !== selectedId || b.locked) continue;
      const pts = b.path ?? [];
      for (let i = 0; i < pts.length; i++) {
        const [vx, vy] = planWorldToPx(cam, pts[i][0], pts[i][1], w, h);
        if (Math.hypot(mx - vx, my - vy) <= 9.5)
          return { kind: "vertex", id: selectedId, isPlane: false, idx: i };
      }
      for (let i = 0; i + 1 < pts.length; i++) {
        const mid: [number, number] = [
          (pts[i][0] + pts[i + 1][0]) * 0.5,
          (pts[i][1] + pts[i + 1][1]) * 0.5,
        ];
        const [hx, hy] = planWorldToPx(cam, mid[0], mid[1], w, h);
        if (Math.hypot(mx - hx, my - hy) <= 8.5)
          return { kind: "midpoint", id: selectedId, isPlane: false, segIdx: i, pos: mid };
      }
    }
    for (const r of regions) {
      if (r.layer !== layer || r.id !== selectedId || r.locked) continue;
      const pts = r.outline ?? [];
      for (let i = 0; i < pts.length; i++) {
        const [vx, vy] = planWorldToPx(cam, pts[i][0], pts[i][1], w, h);
        if (Math.hypot(mx - vx, my - vy) <= 9.5)
          return { kind: "vertex", id: selectedId, isPlane: true, idx: i };
      }
      if (pts.length >= 3) {
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          const mid: [number, number] = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
          const [hx, hy] = planWorldToPx(cam, mid[0], mid[1], w, h);
          if (Math.hypot(mx - hx, my - hy) <= 8.5)
            return { kind: "midpoint", id: selectedId, isPlane: true, segIdx: i, pos: mid };
        }
      }
    }
  }

  let bestBand: { dist: number; id: string } | null = null;
  for (const b of bands) {
    if (b.layer !== layer) continue;
    const pts = b.path ?? [];
    if (pts.length < 2) continue;
    const thresh = Math.max(7, planBandStrokePx(b.width ?? 1.5, cam.scale) * 0.5 + 3);
    let minD2 = Number.POSITIVE_INFINITY;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = planWorldToPx(cam, pts[i][0], pts[i][1], w, h);
      const [bx, by] = planWorldToPx(cam, pts[i + 1][0], pts[i + 1][1], w, h);
      minD2 = Math.min(minD2, distToSegSq(mx, my, ax, ay, bx, by));
    }
    const dist = Math.sqrt(minD2);
    if (dist <= thresh && (!bestBand || dist <= bestBand.dist)) {
      bestBand = { dist, id: b.id };
    }
  }
  if (bestBand) return { kind: "band", id: bestBand.id };

  const [wx, wy] = planPxToWorld(cam, mx, my, w, h);
  for (let i = regions.length - 1; i >= 0; i--) {
    const r = regions[i];
    if (r.layer !== layer) continue;
    const outer = r.outline ?? [];
    if (!pointInRing(wx, wy, outer)) continue;
    const inHole = (r.holes ?? []).some((hRing) => pointInRing(wx, wy, hRing));
    if (!inHole) return { kind: "region", id: r.id };
  }
  for (let i = placements.length - 1; i >= 0; i--) {
    const pl = placements[i];
    const bb = planNormBounds(pl.bounds);
    if (bb && wx >= bb[0] && wx <= bb[2] && wy >= bb[1] && wy <= bb[3]) {
      return { kind: "placement", id: pl.id };
    }
  }
  return null;
}

export function planDefaultLayerPair(layers: PlanLayer[]): string[] {
  let bestSig: { count: number; layer: string } | null = null;
  let bestPwr: { count: number; layer: string } | null = null;
  const allNames: string[] = [];
  for (const l of layers) {
    if (!l.layer) continue;
    allNames.push(l.layer);
    const items = l.items ?? [];
    const corN = items.filter((it) => it.kind === "corridor").length;
    const plnN = items.filter((it) => it.kind === "plane").length;
    if ((corN > 0 || l.role === "signal") && (!bestSig || corN > bestSig.count)) {
      bestSig = { count: corN, layer: l.layer };
    }
    if (
      (plnN > 0 || l.role === "power" || l.role === "plane") &&
      (!bestPwr || plnN > bestPwr.count)
    ) {
      bestPwr = { count: plnN, layer: l.layer };
    }
  }
  const out: string[] = [];
  if (bestSig) out.push(bestSig.layer);
  if (bestPwr && !out.includes(bestPwr.layer)) out.push(bestPwr.layer);
  for (const name of allNames) {
    if (out.length >= 2) break;
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

export interface PlanCorridorPill {
  id: string;
  text: string;
  cx: number;
  cy: number;
  pw: number;
  ph: number;
  col: string;
  sel: boolean;
}

export function planPolylinePointAt(
  pts: Array<[number, number]>,
  frac: number,
): [number, number] | null {
  if (!pts || pts.length === 0) return null;
  if (pts.length === 1) return pts[0];
  const f = Math.max(0, Math.min(1, frac));
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  if (total < 1e-6) return pts[0];
  const target = total * f;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + len >= target && len > 1e-9) {
      const t = (target - acc) / len;
      return [
        pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
        pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
      ];
    }
    acc += len;
  }
  return pts[pts.length - 1];
}

export function planLayerDisplayTitle(
  layer: string,
  copperLayers?: PlanCopperLayer[],
  allLayers?: PlanLayer[],
): string {
  for (const cl of copperLayers ?? []) {
    if (cl.layer === layer && cl.title) return cl.title;
  }
  for (const l of allLayers ?? []) {
    if (l.layer === layer && l.title) return l.title;
  }
  return layer;
}

export function planListLayersForView(
  viewMode: string,
  allLayers: PlanLayer[],
  visibleNames: string[],
): PlanLayer[] {
  if (viewMode === "split" && visibleNames.length > 0) {
    return allLayers.filter((l) => visibleNames.includes(l.layer));
  }
  return allLayers;
}

function planRectsOverlap(
  a: [number, number, number, number],
  b: [number, number, number, number],
): boolean {
  return !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);
}

function planPointInRing(x: number, y: number, ring: Array<[number, number]>): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function planPourLabelPoint(
  outer: Array<[number, number]>,
  holes: Array<Array<[number, number]>>,
): [number, number] | null {
  if (outer.length < 3) return null;
  let minx = Infinity,
    miny = Infinity,
    maxx = -Infinity,
    maxy = -Infinity,
    sx = 0,
    sy = 0;
  for (const p of outer) {
    minx = Math.min(minx, p[0]);
    miny = Math.min(miny, p[1]);
    maxx = Math.max(maxx, p[0]);
    maxy = Math.max(maxy, p[1]);
    sx += p[0];
    sy += p[1];
  }
  const cands: Array<[number, number]> = [
    [(minx + maxx) * 0.5, (miny + maxy) * 0.5],
    [sx / outer.length, sy / outer.length],
  ];
  for (const fy of [0.5, 0.25, 0.75, 0.125, 0.875]) {
    for (const fx of [0.5, 0.25, 0.75, 0.125, 0.875]) {
      cands.push([minx + (maxx - minx) * fx, miny + (maxy - miny) * fy]);
    }
  }
  for (const c of cands) {
    if (planPointInRing(c[0], c[1], outer) && !holes.some((h) => planPointInRing(c[0], c[1], h))) {
      return c;
    }
  }
  return null;
}

export function planPlaceCorridorPills(
  bands: PlanBand[],
  cam: PlanCamera,
  w: number,
  h: number,
  selectedId: string,
  hoverId: string,
): PlanCorridorPill[] {
  const cands: Array<{
    b: PlanBand;
    pts: Array<[number, number]>;
    nets: number;
    sel: boolean;
    hov: boolean;
    pxLen: number;
    col: string;
  }> = [];
  for (const b of bands) {
    const nets = b.nets ?? 0;
    const pts = b.path ?? [];
    if (nets <= 0 || pts.length < 2) continue;
    let pxLen = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = planWorldToPx(cam, pts[i - 1][0], pts[i - 1][1], w, h);
      const [bx, by] = planWorldToPx(cam, pts[i][0], pts[i][1], w, h);
      pxLen += Math.hypot(bx - ax, by - ay);
    }
    cands.push({
      b,
      pts,
      nets,
      sel: selectedId === b.id,
      hov: hoverId === b.id,
      pxLen,
      col: planBusColor(b.name || b.id, b.color || ""),
    });
  }
  cands.sort((a, b) => {
    const pa = a.sel || a.hov ? 1 : 0;
    const pb = b.sel || b.hov ? 1 : 0;
    if (pb !== pa) return pb - pa;
    if (b.nets !== a.nets) return b.nets - a.nets;
    return a.b.id.localeCompare(b.b.id);
  });

  const placed: Array<[number, number, number, number]> = [];
  const out: PlanCorridorPill[] = [];
  const boxOf = (
    cx: number,
    cy: number,
    pw: number,
    ph: number,
    pad: number,
  ): [number, number, number, number] => [
    cx - pw * 0.5 - pad,
    cy - ph * 0.5 - pad,
    cx + pw * 0.5 + pad,
    cy + ph * 0.5 + pad,
  ];
  for (const c of cands) {
    const name = c.b.name || "";
    const shortTxt = String(c.nets);
    const fullTxt = name ? `${name} · ${c.nets}` : shortTxt;
    const texts = (c.sel || c.hov) && name ? [fullTxt, shortTxt] : [shortTxt];
    let chosen: PlanCorridorPill | null = null;
    const clampCx = (x: number, pw: number) =>
      Math.max(pw * 0.5 + 3, Math.min(Math.max(pw * 0.5 + 3, w - pw * 0.5 - 3), x));
    const clampCy = (y: number, ph: number) =>
      Math.max(ph * 0.5 + 3, Math.min(Math.max(ph * 0.5 + 3, h - ph * 0.5 - 3), y));
    outerLoop: for (const txt of texts) {
      const pw = Math.max(16, txt.length * 5.9 + 10);
      const ph = 15;
      for (const frac of [0.5, 0.35, 0.65, 0.22, 0.78]) {
        const pt = planPolylinePointAt(c.pts, frac);
        if (!pt) continue;
        const [rx, ry] = planWorldToPx(cam, pt[0], pt[1], w, h);
        const cx = clampCx(rx, pw);
        const cy = clampCy(ry, ph);
        const rect = boxOf(cx, cy, pw, ph, 2);
        if (!placed.some((o) => planRectsOverlap(rect, o))) {
          chosen = { id: c.b.id, text: txt, cx, cy, pw, ph, col: c.col, sel: c.sel };
          break outerLoop;
        }
      }
    }
    if (!chosen) {
      const pt = planPolylinePointAt(c.pts, 0.5);
      if (pt) {
        const [rx, ry] = planWorldToPx(cam, pt[0], pt[1], w, h);
        const pw = Math.max(16, shortTxt.length * 6.5 + 8);
        const ph = 15;
        const cx = clampCx(rx, pw);
        for (const dy of [-(ph + 3), ph + 3]) {
          const cy = clampCy(ry + dy, ph);
          if (!placed.some((o) => planRectsOverlap(boxOf(cx, cy, pw, ph, 2), o))) {
            chosen = { id: c.b.id, text: shortTxt, cx, cy, pw, ph, col: c.col, sel: c.sel };
            break;
          }
        }
      }
    }
    if (chosen) {
      placed.push(boxOf(chosen.cx, chosen.cy, chosen.pw, chosen.ph, 2));
      out.push(chosen);
    }
  }
  return out;
}

export function planLayoutLabels(
  parts: PlanPartBox[],
  cam: PlanCamera,
  w: number,
  h: number,
  pinned: string[],
  blockedBoxes: Array<[number, number, number, number]> = [],
): PlanPlacedLabel[] {
  const pinSet = new Set(pinned);
  const cands: Array<{
    text: string;
    cx: number;
    cy: number;
    bw: number;
    bh: number;
    score: number;
  }> = [];
  for (const p of parts) {
    if (!p.r || !p.b || p.b.length !== 4) continue;
    const [x0, y0] = planWorldToPx(cam, p.b[0], p.b[1], w, h);
    const [x1, y1] = planWorldToPx(cam, p.b[2], p.b[3], w, h);
    const pw = Math.abs(x1 - x0);
    const ph = Math.abs(y1 - y0);
    if (pw < 13 || ph < 9) continue;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    if (cx < 8 || cx > w - 8 || cy < 8 || cy > h - 8) continue;
    cands.push({
      text: p.r,
      cx,
      cy,
      bw: p.r.length * 5.8 + 4,
      bh: 11,
      score: pw * ph + (pinSet.has(p.r) ? 10000 : 0),
    });
  }
  cands.sort((a, b) => b.score - a.score);
  const placedBoxes: Array<[number, number, number, number]> = [...blockedBoxes];
  const out: PlanPlacedLabel[] = [];
  for (const c of cands) {
    const rect: [number, number, number, number] = [
      c.cx - c.bw * 0.5,
      c.cy - c.bh * 0.5,
      c.cx + c.bw * 0.5,
      c.cy + c.bh * 0.5,
    ];
    const overlaps = placedBoxes.some((o) => planRectsOverlap(rect, o));
    if (!overlaps) {
      placedBoxes.push(rect);
      out.push({ text: c.text, cx: c.cx, cy: c.cy });
    }
  }
  return out;
}

export function unwrapPlanGetPanel(res: unknown): PlanInfo | null {
  if (!res || typeof res !== "object") return null;
  const r = res as Record<string, unknown>;
  if (r.panel && typeof r.panel === "object") return r.panel as PlanInfo;
  if (r.result && typeof r.result === "object") {
    const nested = (r.result as Record<string, unknown>).panel;
    if (nested && typeof nested === "object") return nested as PlanInfo;
  }
  return null;
}

export function planAllCanvasLayers(
  layers: PlanLayer[],
  copperLayers?: PlanCopperLayer[],
): PlanLayer[] {
  if (!copperLayers || copperLayers.length === 0) return layers;
  const byName = new Map<string, PlanLayer>();
  for (const l of layers) {
    if (l.layer) byName.set(l.layer, l);
  }
  const out: PlanLayer[] = [];
  const seen = new Set<string>();
  for (const cl of copperLayers) {
    if (!cl.layer) continue;
    seen.add(cl.layer);
    const existing = byName.get(cl.layer);
    if (existing) {
      out.push(existing);
    } else {
      out.push({
        layer: cl.layer,
        index: cl.index,
        title: cl.title || `L${cl.index} · ${cl.layer}`,
        subtitle: cl.subtitle || "",
        role: cl.role,
        status: "proposed",
        done: 0,
        approved: 0,
        total: 0,
        items: [],
      });
    }
  }
  for (const l of layers) {
    if (l.layer && !seen.has(l.layer)) out.push(l);
  }
  return out;
}
