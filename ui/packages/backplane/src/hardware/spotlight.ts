/**
 * Parts one panel asks another to show: a check or a BOM line opens the board with its parts
 * lit. The drawing may not be open yet, so the ask waits until the drawing takes it.
 */
import type { Drawing } from "../views.ts";

export interface Spotlight {
  readonly thread: string;
  readonly view: Drawing;
  readonly refs: ReadonlyArray<string>;
  /** Where to look, in the document's millimetres `[x0, y0, x1, y1]`; else wherever the parts are. */
  readonly box: readonly [number, number, number, number] | null;
}

let held: Spotlight | null = null;
const listeners = new Set<() => void>();

export function askSpotlight(next: Spotlight): void {
  held = next;
  for (const listener of listeners) listener();
}

export const spotlightOn = (thread: string, view: Drawing): Spotlight | null =>
  held !== null && held.thread === thread && held.view === view ? held : null;

export function dropSpotlight(taken: Spotlight): void {
  if (held === taken) held = null;
}

export function onSpotlight(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
