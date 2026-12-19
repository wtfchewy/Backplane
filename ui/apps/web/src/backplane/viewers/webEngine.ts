/** The browser's drawing engine: WebGL for a model, a canvas for a plot. */
import type { HubConnection } from "@t3tools/backplane/hub";
import { decodeCbor, decodePlot2DFrame, type PlotChunk } from "@t3tools/backplane/hardware/cbor";
import type { DrawingEngine, DrawingEvents } from "@t3tools/backplane/hardware/viewer";
import { Mouse, mouseSettings, watchMouse } from "@t3tools/backplane/mouse";

import { Plot2DViewer } from "./engine/plot2d";
import { Solid3DViewer, type SolidShadeMode, type SolidWireMode } from "./engine/solid3d";

export interface WebLook {
  readonly wire: SolidWireMode;
  readonly shade: SolidShadeMode;
}

export const PLAIN_LOOK: WebLook = { wire: "off", shade: "studio" };

/** Drawn pieces a connection has already sent; the hub names them instead of sending them again. */
interface SentPieces {
  readonly byHash: Map<string, PlotChunk>;
  readonly byPlot: Map<string, PlotChunk[]>;
}
const sentPieces = new WeakMap<HubConnection, SentPieces>();

function piecesOf(hub: HubConnection): SentPieces {
  let sent = sentPieces.get(hub);
  if (!sent) {
    sent = { byHash: new Map(), byPlot: new Map() };
    sentPieces.set(hub, sent);
  }
  return sent;
}

function mapOf(raw: ArrayBuffer) {
  const map = decodeCbor(new Uint8Array(raw));
  return map === null ||
    typeof map !== "object" ||
    Array.isArray(map) ||
    map instanceof Uint8Array ||
    map.t !== "plot"
    ? null
    : map;
}

const nothing = () => undefined;

function solidEngine(
  stage: HTMLElement,
  hub: HubConnection,
  on: DrawingEvents,
): DrawingEngine<WebLook> {
  const solid = new Solid3DViewer(stage, {
    onStatus: (text, streaming = false) => on.onStatus(text, streaming),
  });
  const setMouse = () => solid.setMouse(new Mouse("3d", mouseSettings(hub)));
  setMouse();
  const offMouse = watchMouse(hub, setMouse);
  return {
    frame: (raw) => {
      const map = mapOf(raw);
      if (!map || !(map.mesh instanceof Uint8Array || map.parts)) return;
      solid.handleFrame(map);
      if (map.mesh && !map.part && typeof map.key === "string") on.onModel(map.key);
    },
    keptChunks: () => [],
    keptModel: () => solid.keptToken(),
    setTheme: (light, backdrop) => solid.setTheme(light, backdrop),
    setLook: ({ wire, shade }) => {
      solid.setWireframe(wire);
      solid.setShading(shade);
    },
    setLayers: nothing,
    setHighlights: nothing,
    zoomToBoxMm: nothing,
    zoomToHighlights: nothing,
    fit: () => solid.fit(),
    lookFrom: (view) => solid.setView(view),
    toScreen: () => null,
    destroy: () => {
      offMouse();
      solid.destroy();
      stage.replaceChildren();
    },
  };
}

function plotEngine(
  stage: HTMLElement,
  hub: HubConnection,
  on: DrawingEvents,
): DrawingEngine<WebLook> {
  const plot = new Plot2DViewer(stage, {
    onPick: on.onPick,
    onMenu: on.onMenu,
    onOpen: on.onOpen,
    onUserMove: on.onUserMove,
    onDraw: on.onDraw,
  });
  const setMouse = () => plot.setMouse(new Mouse("2d", mouseSettings(hub)));
  setMouse();
  const offMouse = watchMouse(hub, setMouse);
  return {
    frame: (raw) => {
      const map = mapOf(raw);
      if (!map || map.mesh || map.parts) return;
      const sent = piecesOf(hub);
      // Pieces sent by their place are those of the plot this one was made from.
      const base = typeof map.base === "string" ? (sent.byPlot.get(map.base) ?? []) : [];
      const drawn = decodePlot2DFrame(map, base, sent.byHash);
      sent.byPlot.set(drawn.key, drawn.chunks);
      plot.setFrame(drawn);
      const { key, note, warn } = drawn;
      on.onPlot({ key, note, warn, layers: plot.presentColors() });
    },
    keptChunks: () => [...piecesOf(hub).byHash.keys()],
    keptModel: () => "",
    setTheme: (light, backdrop) => plot.setTheme(light, backdrop),
    setLook: nothing,
    setLayers: (masks) => plot.setLayers(masks),
    setHighlights: (pieces) => plot.setHighlights(pieces.map(([at, idx]) => [at, idx])),
    zoomToBoxMm: ([x0, y0, x1, y1]) => plot.zoomToBoxMm([x0, y0, x1, y1]),
    zoomToHighlights: () => plot.zoomToHighlights(),
    fit: () => plot.fit(),
    lookFrom: nothing,
    toScreen: ([x, y]) => plot.toScreen([x, y]),
    destroy: () => {
      offMouse();
      plot.destroy();
      stage.replaceChildren();
    },
  };
}

export const webEngine = (
  stage: HTMLElement,
  hub: HubConnection,
  solid: boolean,
  on: DrawingEvents,
): DrawingEngine<WebLook> => (solid ? solidEngine(stage, hub, on) : plotEngine(stage, hub, on));
