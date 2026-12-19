/**
 * What the mouse and the trackpad do over a drawing. The bindings are the person's, set on the
 * hub's Mouse and trackpad page: one text for boards and schematics and one for 3D, a preset's
 * name and then what was changed (`kicad;middle=zoom;wheel=pan`). This reads them the way the
 * hub's own table does (`native/host/src/mouse.rs`).
 */
import type { HubConnection } from "./hub.ts";

export type MouseAction = "none" | "pan" | "pan-h" | "pan-v" | "zoom" | "rotate" | "roll";
export type MouseKind = "2d" | "3d";
export type MouseButton = "left" | "middle" | "right";
export type MouseNav = "history" | "threads" | "off";

/** The hub's `mouse` settings as stored; "" is the default. */
export interface MouseSettings {
  readonly "2d"?: string;
  readonly "3d"?: string;
  readonly invert?: string;
  readonly natural?: string;
  readonly nav?: string;
}

interface Scheme {
  readonly inputs: Readonly<Record<string, MouseAction>>;
  /** The button whose click selects. */
  readonly select: MouseButton | null;
  /** Two fingers on a trackpad pan; else they are the wheel. */
  readonly scrollPans: boolean;
  readonly pinch: boolean;
}

interface Modifiers {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

const DRAGS = ["left", "middle", "right", "shift-left", "ctrl-left", "alt-left"];
const WHEELS = ["wheel", "shift-wheel", "ctrl-wheel", "alt-wheel"];
const DRAG_ACTIONS: Readonly<Record<MouseKind, ReadonlyArray<string>>> = {
  "2d": ["none", "pan", "zoom"],
  "3d": ["none", "pan", "zoom", "rotate", "roll"],
};
const WHEEL_ACTIONS = ["none", "zoom", "pan", "pan-h", "pan-v"];
const BUTTONS = ["left", "middle", "right"] as const;

const inputs = (drags: string, wheels: string) =>
  Object.fromEntries(
    [...DRAGS, ...WHEELS].map((input, index) => [input, `${drags} ${wheels}`.split(" ")[index]]),
  ) as Record<string, MouseAction>;

const PRESETS: Readonly<Record<string, Readonly<Record<MouseKind, Scheme>>>> = {
  kicad: {
    "2d": {
      inputs: inputs("none pan pan none none none", "zoom pan-v pan-h none"),
      select: "left",
      scrollPans: true,
      pinch: true,
    },
    "3d": {
      inputs: inputs("rotate pan pan none none none", "zoom pan-v pan-h none"),
      select: "left",
      scrollPans: false,
      pinch: true,
    },
  },
  legacy: {
    "2d": {
      inputs: inputs("pan none none none none none", "zoom none zoom none"),
      select: "left",
      scrollPans: true,
      pinch: true,
    },
    "3d": {
      inputs: inputs("rotate pan pan pan pan roll", "zoom none zoom none"),
      select: "left",
      scrollPans: false,
      pinch: true,
    },
  },
};

/** A part of the text this kind does not have is left out, as the hub does. */
function schemeOf(kind: MouseKind, text: string): Scheme {
  const [base = "", ...changes] = text.split(";").map((part) => part.trim());
  let scheme = (PRESETS[base] ?? PRESETS.kicad!)[kind];
  for (const change of changes) {
    const [key = "", value = ""] = change.split("=").map((part) => part.trim());
    const actions = DRAGS.includes(key)
      ? DRAG_ACTIONS[kind]
      : WHEELS.includes(key)
        ? WHEEL_ACTIONS
        : [];
    if (actions.includes(value)) {
      scheme = { ...scheme, inputs: { ...scheme.inputs, [key]: value as MouseAction } };
    } else if (key === "select") {
      const button = BUTTONS.find((name) => name === value);
      if (button || value === "none") scheme = { ...scheme, select: button ?? null };
    } else if (key === "scroll" && (value === "pan" || value === "wheel")) {
      scheme = { ...scheme, scrollPans: value === "pan" };
    } else if (key === "pinch" && (value === "zoom" || value === "off")) {
      scheme = { ...scheme, pinch: value === "zoom" };
    }
  }
  return scheme;
}

/** What a wheel turn does: `zoom` over 1 is closer, a pan is in pixels the drawing moves by. */
export type WheelMove =
  | { readonly kind: "none" }
  | { readonly kind: "zoom"; readonly factor: number }
  | { readonly kind: "pan"; readonly dx: number; readonly dy: number };

type WheelLike = Modifiers &
  Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode"> & { readonly wheelDeltaY?: number };

const NONE: WheelMove = { kind: "none" };
/** Pixels one notch of a wheel pans by. */
const NOTCH_PAN = 40;
const NOTCH_ZOOM = 1.16;

/**
 * The notches a mouse wheel turned, or null for a trackpad. Browsers only say so in Firefox; the
 * others still report the old 120 a notch, which for a trackpad is always three times its pixels.
 */
function notchesOf(event: WheelLike): number | null {
  if (event.deltaMode !== 0) return event.deltaY / 3;
  const old = event.wheelDeltaY ?? 0;
  if (old === 0 || old % 120 !== 0 || old === -3 * event.deltaY) return null;
  return -old / 120;
}

export class Mouse {
  readonly #scheme: Scheme;
  readonly #invert: boolean;
  readonly #natural: boolean;

  constructor(kind: MouseKind, settings: MouseSettings = {}) {
    this.#scheme = schemeOf(kind, settings[kind] ?? "");
    this.#invert = settings.invert === "on";
    this.#natural = settings.natural?.trim() !== "off";
  }

  /** What dragging with this button does; Alt counts before Shift, and Shift before Control. */
  drag(button: number, held: Modifiers): MouseAction {
    const name = BUTTONS[button];
    if (name === undefined) return "none";
    const modifier = held.altKey
      ? "alt-"
      : held.shiftKey
        ? "shift-"
        : held.ctrlKey || held.metaKey
          ? "ctrl-"
          : "";
    return this.#scheme.inputs[modifier + name] ?? "none";
  }

  selects(button: number, held: Modifiers): boolean {
    const plain = !held.altKey && !held.shiftKey && !held.ctrlKey && !held.metaKey;
    return plain && this.#scheme.select !== null && BUTTONS[button] === this.#scheme.select;
  }

  wheel(event: WheelLike): WheelMove {
    const notches = notchesOf(event);
    const sign = this.#invert ? -1 : 1;
    const pan = (dx: number, dy: number): WheelMove =>
      this.#natural ? { kind: "pan", dx: -dx, dy: -dy } : { kind: "pan", dx, dy };
    const zoom = (power: number): WheelMove => ({ kind: "zoom", factor: NOTCH_ZOOM ** power });
    // A browser sends a trackpad's pinch as a wheel with Control held.
    if (notches === null && event.ctrlKey) {
      return this.#scheme.pinch ? zoom((-event.deltaY * sign) / 15) : NONE;
    }
    if (notches === null && this.#scheme.scrollPans) return pan(event.deltaX, event.deltaY);
    const modifier = event.shiftKey
      ? "shift-"
      : event.ctrlKey || event.metaKey
        ? "ctrl-"
        : event.altKey
          ? "alt-"
          : "";
    // Browsers turn a wheel with Shift held sideways.
    const x = notches === null ? event.deltaX : 0;
    const y = notches === null ? event.deltaY : (notches || Math.sign(event.deltaX)) * NOTCH_PAN;
    switch (this.#scheme.inputs[`${modifier}wheel`]) {
      case "zoom":
        return zoom((-y * sign) / NOTCH_PAN);
      case "pan":
        return pan(x, y);
      case "pan-h":
        return pan(x || y, 0);
      case "pan-v":
        return pan(0, y || x);
      default:
        return NONE;
    }
  }
}

export const mouseNavOf = ({ nav }: MouseSettings): MouseNav =>
  nav === "threads" || nav === "off" ? nav : "history";

const held = new WeakMap<HubConnection, MouseSettings>();

/** The hub's mouse settings as they stand now. */
export const mouseSettings = (hub: HubConnection): MouseSettings => held.get(hub) ?? {};

/** Keeps `mouseSettings` up to date, and calls `listener` at first and at each change. */
export function watchMouse(
  hub: HubConnection,
  listener: (settings: MouseSettings) => void,
): () => void {
  let current = true;
  const take = (settings: MouseSettings) => {
    if (!current) return;
    held.set(hub, settings);
    listener(settings);
  };
  void hub.hello.then(
    (hello) => take(held.get(hub) ?? hello.mouse ?? {}),
    () => undefined,
  );
  const stop = hub.onPush((push) => {
    if (push.k === "mouse") take(push.mouse as MouseSettings);
  });
  return () => {
    current = false;
    stop();
  };
}
