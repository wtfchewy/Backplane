/** Where the window was, and whether it can go back there. */
export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const DEFAULT_SIZE = { width: 1100, height: 780 } as const;
export const MIN_SIZE = { width: 400, height: 360 } as const;

// A window snapped to a display edge can be reported 1px past that edge.
const EDGE = 1;

const inside = (window: Bounds, display: Bounds) =>
  window.x >= display.x - EDGE &&
  window.y >= display.y - EDGE &&
  window.x + window.width <= display.x + display.width + EDGE &&
  window.y + window.height <= display.y + display.height + EDGE;

function overlap(a: Bounds, b: Bounds): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

const displayOf = (bounds: Bounds, displays: readonly Bounds[]) =>
  displays
    .map((display) => ({ display, area: overlap(bounds, display) }))
    .filter(({ area }) => area > 0)
    .sort((a, b) => b.area - a.area)[0]?.display;

export function readBounds(value: unknown): Bounds | null {
  if (typeof value !== "object" || value === null) return null;
  const { x, y, width, height } = value as Partial<Record<keyof Bounds, unknown>>;
  if (![x, y, width, height].every(Number.isSafeInteger)) return null;
  const bounds = { x, y, width, height } as Bounds;
  return bounds.width >= MIN_SIZE.width && bounds.height >= MIN_SIZE.height ? bounds : null;
}

/** The saved place, when a display still shows all of it. */
export const restorable = (saved: Bounds | null, displays: readonly Bounds[]): Bounds | null =>
  saved !== null && displays.some((display) => inside(saved, display)) ? saved : null;

/** A maximized window's normal place can be on, or reach into, another display than the window. */
export function normalOnDisplay(
  normal: Bounds,
  window: Bounds,
  displays: readonly Bounds[],
): Bounds {
  const target = displayOf(window, displays);
  if (target === undefined || inside(normal, target)) return normal;
  const source = displayOf(normal, displays) ?? target;
  const width = Math.min(normal.width, target.width);
  const height = Math.min(normal.height, target.height);
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
  return {
    x: clamp(target.x + normal.x - source.x, target.x, target.x + target.width - width),
    y: clamp(target.y + normal.y - source.y, target.y, target.y + target.height - height),
    width,
    height,
  };
}
