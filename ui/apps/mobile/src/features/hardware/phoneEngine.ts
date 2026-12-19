/** The phone's drawing engine: the hub's frames go to the native Metal view as they came. */
import type { SolidViewName } from "@t3tools/backplane/hardware/cameraViews";
import { plotKeyOf } from "@t3tools/backplane/hardware/cbor";
import { aeChunkColor } from "@t3tools/backplane/hardware/theme";
import type { DrawingEngine, DrawingEvents, PickHit } from "@t3tools/backplane/hardware/viewer";

/** In the order the native view numbers them. */
export const SHADINGS = ["shaded", "edges", "xray", "wire"] as const;
export type Shading = (typeof SHADINGS)[number];

export interface PhoneLook {
  readonly shading: Shading;
  readonly ortho: boolean;
  readonly hidden: ReadonlyArray<number>;
}

export const PLAIN_LOOK: PhoneLook = { shading: "shaded", ortho: false, hidden: [] };

/** A colour of −1 and an opacity over 1 leave a piece as the hub sent it. */
export interface DrawingPalette {
  readonly rgb: ReadonlyArray<number>;
  readonly alpha: ReadonlyArray<number>;
}

export interface SolidBody {
  readonly id: number;
  readonly color: number;
  /** Stands for all the small ones together. */
  readonly rest: boolean;
}

export interface NativePlace {
  readonly at: number;
  readonly idx: number;
  readonly x: number;
  readonly y: number;
}

export interface NativeDrawingEvents {
  readonly onReady: { readonly metal: boolean };
  readonly onPlot: {
    readonly key: string;
    readonly note: string;
    readonly warn: boolean;
    readonly layers: ReadonlyArray<number>;
  };
  readonly onModel: { readonly key: string; readonly bodies: ReadonlyArray<SolidBody> };
  readonly onParts: { readonly done: number; readonly of: number };
  readonly onPick: NativePlace;
  readonly onHold: NativePlace;
  readonly onMove: Readonly<Record<string, never>>;
  readonly onPin: { readonly id: string };
  readonly onFailure: { readonly what: "pieces" | "model" };
}

/** What the native view can be told; each answers once it is done on the main thread. */
export interface DrawingHandle {
  readonly draw: (
    frame: Uint8Array,
    hub: number,
    source: string,
    palette: DrawingPalette,
  ) => Promise<void>;
  readonly showKept: (source: string, keys: ReadonlyArray<string>) => Promise<void>;
  readonly setGround: (plot: number, top: number, bottom: number) => Promise<void>;
  readonly setPalette: (palette: DrawingPalette) => Promise<void>;
  readonly setLayers: (off: number, dim: number, lift: number) => Promise<void>;
  readonly setLook: (
    shading: number,
    ortho: boolean,
    hidden: ReadonlyArray<number>,
  ) => Promise<void>;
  readonly light: (pieces: ReadonlyArray<number>) => Promise<void>;
  readonly zoomTo: (box: ReadonlyArray<number>) => Promise<void>;
  readonly zoomToLit: () => Promise<void>;
  readonly fit: () => Promise<void>;
  readonly lookFrom: (view: Exclude<SolidViewName, "fit">) => Promise<void>;
}

export interface DrawingStore {
  readonly keptPieces: () => ReadonlyArray<string>;
  readonly keptModel: (source: string) => Promise<string>;
}

export interface EngineWords {
  readonly parts: (done: number, of: number) => string;
  readonly pieces: string;
  readonly model: string;
}

type Heard = {
  readonly [Name in Exclude<keyof NativeDrawingEvents, "onReady" | "onPin">]: (
    body: NativeDrawingEvents[Name],
  ) => void;
};

export interface PhoneEngine extends DrawingEngine<PhoneLook> {
  readonly heard: Heard;
}

const LAYERS = 32;
const LIGHT_GROUND = [0xf5f6f8, 0xe1e4e9] as const;
const DARK_GROUND = [0x4d535e, 0x353a43] as const;

export function paletteOf(light: boolean, key: string): DrawingPalette {
  const colors = Array.from({ length: LAYERS }, (_, layer) =>
    aeChunkColor(light, key, layer, -1, 2, false),
  );
  return { rgb: colors.map(([rgb]) => rgb), alpha: colors.map(([, alpha]) => alpha) };
}

const hitOf = ({ at, idx }: NativePlace): PickHit | null =>
  at < 0 || idx < 0 ? null : { at, idx };

// The view can close while it is being told something.
const tell = (told: Promise<void>) => void told.catch(() => undefined);

export function phoneEngine(props: {
  readonly view: DrawingHandle;
  readonly store: DrawingStore;
  /** Names the connection: a plot may be told from the ones before it on the same one. */
  readonly hub: number;
  readonly source: () => string;
  readonly words: EngineWords;
  readonly on: DrawingEvents;
  readonly onBodies: (bodies: ReadonlyArray<SolidBody>) => void;
}): PhoneEngine {
  const { view, store, hub, source, words, on } = props;
  let light = false;
  let drawn = "";
  return {
    frame: (raw) => {
      const bytes = new Uint8Array(raw);
      tell(view.draw(bytes, hub, source(), paletteOf(light, plotKeyOf(bytes) ?? "")));
    },
    keptChunks: store.keptPieces,
    keptModel: store.keptModel,
    watching: (keys) => tell(view.showKept(source(), [...keys])),
    setTheme: (next, [r, g, b]) => {
      light = next;
      const [top, bottom] = light ? LIGHT_GROUND : DARK_GROUND;
      tell(view.setGround((r << 16) | (g << 8) | b, top, bottom));
      if (drawn) tell(view.setPalette(paletteOf(light, drawn)));
    },
    setLook: ({ shading, ortho, hidden }) =>
      tell(view.setLook(SHADINGS.indexOf(shading), ortho, hidden)),
    setLayers: ({ off, dim, lift }) => tell(view.setLayers(off, dim, lift)),
    setHighlights: (pieces) => tell(view.light(pieces.flat())),
    zoomToBoxMm: (box) => tell(view.zoomTo(box)),
    zoomToHighlights: () => tell(view.zoomToLit()),
    fit: () => tell(view.fit()),
    lookFrom: (from) => tell(from === "fit" ? view.fit() : view.lookFrom(from)),
    // The native view keeps the pins in place itself.
    toScreen: () => null,
    destroy: () => undefined,
    heard: {
      onPlot: ({ key, note, warn, layers }) => {
        drawn = key;
        const colors = new Map<number, number>();
        for (let i = 0; i + 1 < layers.length; i += 2) colors.set(layers[i]!, layers[i + 1]!);
        on.onPlot({ key, note, warn, layers: colors });
      },
      onModel: ({ key, bodies }) => {
        props.onBodies(bodies);
        on.onStatus("", false);
        on.onModel(key);
      },
      onParts: ({ done, of }) =>
        done < of ? on.onStatus(words.parts(done, of), true) : on.onStatus("", false),
      onPick: (place) => {
        if (!on.onOpen([place.x, place.y])) on.onPick(hitOf(place), [place.x, place.y]);
      },
      onHold: (place) => on.onMenu(hitOf(place), [place.x, place.y]),
      onMove: () => on.onUserMove(),
      onFailure: ({ what }) => on.onFailure(what === "model" ? words.model : words.pieces),
    },
  };
}
