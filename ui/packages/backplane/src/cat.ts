/**
 * A bot's cat. The hub answers a rig: parts back to front in a 64 x 64 box, each with path data,
 * a fill, an outline, and movements, the outer one first. The sidebar draws it at rest.
 */
import type { ThreadListStatus } from "@t3tools/client-runtime/state/thread-status";

import type { HubConnection } from "./hub.ts";

interface CatMove {
  readonly k: "rot" | "tx" | "ty" | "sx" | "sy" | "op";
  readonly from: number;
  readonly to: number;
  readonly px: number;
  readonly py: number;
  readonly per: number;
  readonly delay: number;
  readonly ease: string;
}

interface RigPart {
  readonly name: string;
  readonly d: string;
  readonly fill: number | null;
  readonly stroke: number | null;
  readonly sw: number;
  readonly alpha: number;
  readonly anims: ReadonlyArray<CatMove>;
}

export interface CatPart {
  readonly d: string;
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly opacity: number;
  readonly transform: string | undefined;
}

export type CatMood = "error" | "idle" | "wait" | "work";

/** How a bot's cat looks while its chat is in this state. */
export const moodOf = (status: ThreadListStatus): CatMood => {
  switch (status) {
    case "working":
    case "preparing":
      return "work";
    case "input":
    case "approval":
    case "action":
    case "request":
      return "wait";
    case "failed":
    case "limited":
      return "error";
    default:
      return "idle";
  }
};

const wave = (x: number) => (1 - Math.cos(2 * Math.PI * x)) / 2;

/** Where a movement is when the animation starts. */
function restingValue(move: CatMove): number {
  const period = Math.max(move.per, 1);
  const t = ((period - (move.delay % period)) % period) / period;
  const eased =
    move.ease === "saw"
      ? t
      : move.ease === "blink"
        ? t < 0.94
          ? 0
          : wave((t - 0.94) / 0.06)
        : wave(t);
  return move.from + (move.to - move.from) * eased;
}

function transformOf(move: CatMove): string {
  const value = restingValue(move);
  const about = (scale: string) =>
    `translate(${move.px} ${move.py}) scale(${scale}) translate(${-move.px} ${-move.py})`;
  switch (move.k) {
    case "rot":
      return `rotate(${value} ${move.px} ${move.py})`;
    case "tx":
      return `translate(${value} 0)`;
    case "ty":
      return `translate(0 ${value})`;
    case "sx":
      return about(`${value} 1`);
    case "sy":
      return about(`1 ${value}`);
    case "op":
      return "";
  }
}

const colorOf = (color: number | null) =>
  color === null ? "none" : `#${color.toString(16).padStart(6, "0")}`;

export function catParts(rig: ReadonlyArray<RigPart>): ReadonlyArray<CatPart> {
  return rig.flatMap((part) => {
    const opacity = part.anims
      .filter((move) => move.k === "op")
      .reduce((value, move) => value * restingValue(move), part.alpha / 255);
    if (opacity <= 0) return [];
    return [
      {
        d: part.d,
        fill: colorOf(part.fill),
        stroke: colorOf(part.stroke),
        strokeWidth: part.sw,
        opacity: Math.min(opacity, 1),
        transform: part.anims.map(transformOf).filter(Boolean).join(" ") || undefined,
      },
    ];
  });
}

const rigs = new Map<string, Promise<ReadonlyArray<CatPart>>>();

/** A cat by its look, or by the look the hub gives a name. It never changes for the same ones. */
export function catOf(
  hub: HubConnection,
  look: number | { readonly name: string },
  color: string,
  mood: CatMood,
) {
  const who = typeof look === "number" ? { look } : look;
  const key = `${JSON.stringify(who)}\n${color}\n${mood}`;
  let parts = rigs.get(key);
  if (!parts) {
    parts = hub
      .call<{ readonly parts: ReadonlyArray<RigPart> }>("cat.rig", { ...who, color, mood })
      .then((rig) => catParts(rig.parts));
    parts.catch(() => rigs.delete(key));
    rigs.set(key, parts);
  }
  return parts;
}
