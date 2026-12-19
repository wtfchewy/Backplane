/** What the routing plan panel works out for itself; every decision about the plan is the hub's. */
import {
  planDefaultLayerPair,
  type PlanBand,
  type PlanBoardGeom,
  type PlanInfo,
  type PlanItem,
  type PlanLayer,
  type PlanPlacement,
  type PlanRegion,
} from "./planModel.ts";
import type { Tone } from "./model.ts";

/** What the person changed and the hub has not published yet, by item. */
export interface PlanEdit {
  readonly deleted?: boolean;
  readonly locked?: boolean;
  readonly width?: number;
  readonly layer?: string;
  readonly [field: string]: unknown;
}
export type PlanEdits = Readonly<Record<string, PlanEdit>>;

/** The board and shapes of a plan. A big one comes without them, to be asked for on its own. */
export interface PlanDrawing {
  readonly board: PlanBoardGeom;
  readonly bands: ReadonlyArray<PlanBand>;
  readonly regions: ReadonlyArray<PlanRegion>;
  readonly placements: ReadonlyArray<PlanPlacement>;
}

const NO_BOARD: PlanBoardGeom = { bbox: [0, 0, 100, 70], outline: [], parts: [] };

export const drawingOf = (plan: PlanInfo): PlanDrawing => ({
  board: plan.board ?? NO_BOARD,
  bands: plan.draw?.bands ?? [],
  regions: plan.draw?.regions ?? [],
  placements: plan.placements ?? [],
});

/** `plan.get`'s answer, which carries the whole panel under `panel`. */
export function panelOf(reply: unknown): PlanInfo | null {
  const held = reply as {
    readonly panel?: PlanInfo;
    readonly result?: { readonly panel?: PlanInfo };
  };
  return held?.panel ?? held?.result?.panel ?? null;
}

function edited<T extends { id: string; state?: string }>(item: T, edits: PlanEdits): T {
  const edit = edits[item.id];
  if (!edit) return item;
  return {
    ...item,
    ...edit,
    edited: true,
    state: item.state === "proposed" ? "edited" : item.state,
  };
}

const kept = <T extends { id: string; state?: string }>(
  items: ReadonlyArray<T>,
  edits: PlanEdits,
) => items.filter((item) => !edits[item.id]?.deleted).map((item) => edited(item, edits));

export const editedDrawing = (drawing: PlanDrawing, edits: PlanEdits): PlanDrawing => ({
  board: drawing.board,
  bands: kept(drawing.bands, edits),
  regions: kept(drawing.regions, edits),
  placements: kept(drawing.placements, edits),
});

/** The layers with the person's edits in them; an item moved to another layer is listed there. */
export function editedLayers(
  layers: ReadonlyArray<PlanLayer>,
  edits: PlanEdits,
): ReadonlyArray<PlanLayer> {
  const all = layers.map((layer) => ({ ...layer, items: kept(layer.items ?? [], edits) }));
  for (const layer of all) {
    const moved = layer.items.filter((item) => {
      const target = edits[item.id]?.layer;
      return target !== undefined && target !== layer.layer && all.some((l) => l.layer === target);
    });
    for (const item of moved) {
      layer.items = layer.items.filter((other) => other !== item);
      all.find((other) => other.layer === edits[item.id]!.layer)!.items.push(item);
    }
  }
  return all;
}

/** The two layers drawn side by side: those picked, while the plan still has them. */
export function shownLayers(
  layers: ReadonlyArray<PlanLayer>,
  picked: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const known = picked.filter((name) => layers.some((layer) => layer.layer === name));
  return known.length > 0 && known.length === picked.length
    ? known.slice(0, 2)
    : planDefaultLayerPair([...layers]);
}

/** The pair after `layer` is asked for: it takes the second place. */
export const withLayer = (shown: ReadonlyArray<string>, layer: string): ReadonlyArray<string> =>
  shown.includes(layer) ? shown : shown[0] === undefined ? [layer] : [shown[0], layer];

export function findItem(
  layers: ReadonlyArray<PlanLayer>,
  id: string,
): { readonly item: PlanItem; readonly layer: string } | null {
  for (const { layer, items } of layers) {
    const item = items?.find((candidate) => candidate.id === id);
    if (item) return { item, layer };
  }
  return null;
}

const DONE = new Set(["routed", "verified"]);
export const isDone = (item: PlanItem): boolean => DONE.has(item.state ?? "");

export function itemTone(state: string | undefined): Tone {
  if (state === "blocked" || state === "failed") return "bad";
  if (state === "proposed" || state === "edited") return "warn";
  return DONE.has(state ?? "") ? "ok" : "quiet";
}

/** The rails a new zone can be drawn for: the plan's own first, then the usual ones. */
export function railsOf(regions: ReadonlyArray<PlanRegion>): ReadonlyArray<string> {
  const own = regions.map((region) => region.rail || region.net || "").filter(Boolean);
  return [...new Set([...own, "GND", "+3V3", "+5V", "+1V8", "+12V", "VBAT"])];
}

export type StepState = "done" | "now" | "blocked" | "ahead";

/** Where a plan stands on the way from proposed to verified: four steps, counted from 1. */
export function stepStates(stage: number, phase: string): ReadonlyArray<StepState> {
  return [1, 2, 3, 4].map((step) => {
    if (stage <= 0 || step > stage) return "ahead";
    if (step < stage || phase === "verified") return "done";
    return phase === "blocked" || phase === "rejected" ? "blocked" : "now";
  });
}
