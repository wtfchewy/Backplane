/**
 * One hardware view on one hub connection: it asks the hub for the view, gives the frames that
 * come back to a drawing engine, and keeps what the panel around the drawing shows.
 *
 * The hub streams one view to a connection at a time, so the view watched last owns the stream.
 */
import type { HubConnection, HubPlotFrame } from "../hub.ts";
import { pickedItemOf, probesOf, type Drawing, type PickedItem } from "../views.ts";
import { cadLinks, isCadFile, type CadLink } from "./cadEditor.ts";
import type { SolidViewName } from "./cameraViews.ts";
import { plotKeyOf } from "./cbor.ts";
import { comparedWith, compareWith, onComparison } from "./comparison.ts";
import { noDrawing, saidOf, type NoDrawing } from "./noDrawing.ts";
import { NO_SHEETS, sheetAt, sheetOn, sheetTreeOf, type Sheet, type SheetTree } from "./sheets.ts";
import { onShowAsked, reportDrawing, reportFailure } from "./shownDrawing.ts";
import {
  boardOn,
  fileIn,
  onShownFile,
  showFile,
  shownFile,
  type BoardRow,
  type FileKind,
} from "./shownFile.ts";
import { dropSpotlight, onSpotlight, spotlightOn } from "./spotlight.ts";
import { aeLayerSwatchRgb } from "./theme.ts";

export type Rgb = readonly [number, number, number];
export type Box = readonly [number, number, number, number];

/** A drawn piece, as the hub's own numbers for it: its chunk in the plot, and its place in that. */
export interface PickHit {
  readonly at: number;
  readonly idx: number;
}

export interface DrawnPlot {
  readonly key: string;
  readonly note: string;
  readonly warn: boolean;
  /** The layers with something on them, each with a colour of its pieces (0xRRGGBB). */
  readonly layers: ReadonlyMap<number, number>;
}

/** What a drawing engine tells the viewer. */
export interface DrawingEvents {
  readonly onPlot: (plot: DrawnPlot) => void;
  readonly onModel: (key: string) => void;
  /** Work on a model: `text` over the empty stage, or beside the model once it is `streaming` in. */
  readonly onStatus: (text: string, streaming: boolean) => void;
  readonly onFailure: (text: string) => void;
  readonly onPick: (hit: PickHit | null, at: readonly [number, number]) => void;
  /** A place was asked about: a right click, or a long press. */
  readonly onMenu: (hit: PickHit | null, at: readonly [number, number]) => void;
  /** A place was pressed to open what is there; false when nothing is. */
  readonly onOpen: (at: readonly [number, number]) => boolean;
  readonly onUserMove: () => void;
  readonly onDraw: () => void;
}

export interface LayerMasks {
  readonly off: number;
  readonly dim: number;
  /** The layer drawn over the others; 255 is none. */
  readonly lift: number;
}

/**
 * What draws a view. `Look` is how it draws a model, which each client has its own choices for.
 * An engine only draws and measures: every decision about the drawing is the hub's.
 */
export interface DrawingEngine<Look> {
  /** A plot or model frame as it came, for one of the keys being watched. */
  readonly frame: (raw: ArrayBuffer) => void;
  /** The drawn pieces it holds by their hashes, so the hub does not send them again. */
  readonly keptChunks: () => ReadonlyArray<string>;
  /** The model it holds of `source`, as `key\tid`; "" for none. */
  readonly keptModel: (source: string) => string | Promise<string>;
  /** The hub has accepted a watch of these keys; its frames follow. */
  readonly watching?: (keys: ReadonlySet<string>) => void;
  readonly setTheme: (light: boolean, backdrop: Rgb) => void;
  readonly setLook: (look: Look) => void;
  readonly setLayers: (masks: LayerMasks) => void;
  readonly setHighlights: (pieces: ReadonlyArray<readonly [number, number]>) => void;
  readonly zoomToBoxMm: (box: Box) => void;
  readonly zoomToHighlights: () => void;
  readonly fit: () => void;
  readonly lookFrom: (view: SolidViewName) => void;
  readonly toScreen: (at: readonly [number, number]) => readonly [number, number] | null;
  readonly destroy: () => void;
}

export interface LayerRow {
  readonly layer: number;
  readonly name: string;
  readonly on: boolean;
  readonly focused: boolean;
  readonly color: string;
}

export interface LayerState {
  readonly rows: ReadonlyArray<LayerRow>;
  /** 0 all, 1 dim the others, 2 only the focused one; null where the plot has no modes. */
  readonly mode: number | null;
  readonly canReset: boolean;
}

/** A file the panel can switch to: a mechanical part, or one of the project's boards. */
export interface ViewFile {
  readonly value: string;
  readonly label: string;
  readonly group: string;
}

/** An earlier version of the design the drawing can be compared with. */
export interface DesignVersion {
  readonly kind: string;
  readonly label: string;
  readonly commit: string;
}

/** Whether the drawing goes to what the agent edits; "paused" once the person moved the view. */
export type FollowState = "off" | "on" | "paused";

interface FollowReply {
  readonly on?: boolean;
  readonly paused?: boolean;
  readonly seq?: number;
  readonly focus?: { readonly page?: string; readonly box?: ReadonlyArray<number> } | null;
}

export type ViewerStatus =
  | { readonly kind: "loading"; readonly text: string }
  | { readonly kind: "ready" }
  | { readonly kind: "nothing"; readonly why: NoDrawing };

/** A place on a board or a sheet, in millimetres. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly layer: string;
  /** The reference of the part there, or "". */
  readonly item: string;
}

export interface ViewerState<Look = unknown> {
  readonly status: ViewerStatus;
  /** A line the hub has about the drawing, such as a file it could not read in full. */
  readonly note: { readonly text: string; readonly warn: boolean } | null;
  readonly layers: LayerState | null;
  readonly picked: PickedItem | null;
  /** Where the picked item was pressed. */
  readonly pickedAt: Spot | null;
  /** The design file on show, from the project's folder; "" while it is not known. */
  readonly design: string;
  readonly files: ReadonlyArray<ViewFile>;
  readonly file: string;
  /** The files the mechanical part links. */
  readonly links: ReadonlyArray<CadLink>;
  /** The schematic's sheets; one or none is nothing to pick from. */
  readonly sheets: ReadonlyArray<Sheet>;
  readonly sheet: string;
  /** How the drawing engine draws a model. */
  readonly look: Look;
  /** The version the drawing is compared with; null draws the design as it is now. */
  readonly against: DesignVersion | null;
  /** What made the design: `kicad`, `altium` or `tscircuit`; "" until the hub has said. */
  readonly source: string;
  /** The sources a project has designs from; one or none is nothing to pick from. */
  readonly sources: ReadonlyArray<string>;
  /** Null where there is nothing to follow. */
  readonly follow: FollowState | null;
}

interface LayersReply {
  readonly own: number;
  readonly focus: string;
  readonly off: number;
  readonly dim: number;
  readonly lift: number;
  readonly layerList?: ReadonlyArray<LayerReplyRow>;
  readonly layerMarks?: ReadonlyArray<LayerReplyRow>;
  readonly layerMode?: number;
  readonly layerModes?: boolean;
  readonly layerReset?: boolean;
  /** The layers a comparison keeps its marks to; 0 is every layer. */
  readonly layerBits?: number;
}

interface LayerReplyRow {
  readonly layer: number;
  readonly name: string;
  readonly on?: boolean;
  readonly active?: boolean;
}

interface MechListReply {
  readonly catalog?: {
    readonly parts?: ReadonlyArray<ViewFile>;
    readonly rel?: string;
    readonly links?: Parameters<typeof cadLinks>[0];
    readonly role?: string;
    readonly err?: string;
    readonly empty?: string;
  } | null;
}

const NO_LIFT = 255;

const watching = new WeakMap<HubConnection, object>();

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class HardwareViewer<Look = unknown> {
  state: ViewerState<Look>;
  readonly #hub: HubConnection;
  readonly #thread: string;
  readonly #view: Drawing;
  readonly #listeners = new Set<() => void>();
  readonly #onMenu = new Set<(spot: Spot) => void>();
  readonly #onDraw = new Set<() => void>();
  readonly #offPlot: () => void;
  readonly #offSpotlight: () => void;
  readonly #offShownFile: () => void;
  readonly #offShowAsked: () => void;
  readonly #offComparison: () => void;
  #engine: DrawingEngine<Look> | undefined;
  #light = false;
  #backdrop: Rgb = [0, 0, 0];
  /** Counts watches, so an answer to an earlier one is dropped. */
  #watch = 0;
  #keys: ReadonlySet<string> | null = null;
  #early: Array<HubPlotFrame> = [];
  /** The plot on show: in a model's view, the board its picks are read from. */
  #plotKey = "";
  /** The drawing on screen; "" while another one is on its way. */
  #drawn = "";
  #colors: ReadonlyMap<number, number> = new Map();
  #present = 0;
  #own = 0;
  #focus = "";
  #bits = 0;
  #tree: SheetTree = NO_SHEETS;
  #treeGen = 0;
  /** The agent's last edit shown, so a redraw does not move the view again. */
  #followed = 0;

  constructor(hub: HubConnection, thread: string, view: Drawing, look: Look) {
    this.#hub = hub;
    this.#thread = thread;
    this.#view = view;
    this.state = {
      status: { kind: "loading", text: "" },
      note: null,
      layers: null,
      picked: null,
      pickedAt: null,
      design: "",
      files: [],
      file: "",
      links: [],
      sheets: [],
      sheet: "",
      look,
      against: comparedWith(thread, view),
      source: "",
      sources: [],
      follow: null,
    };
    this.#offComparison = onComparison((changed, drawing) => {
      if (changed === thread && drawing === view) this.#compare(comparedWith(thread, view));
    });
    this.#offPlot = hub.onPlot((frame) => this.#receive(frame));
    this.#offSpotlight = onSpotlight(() => void this.#spotlight());
    this.#offShownFile = onShownFile((shown, kind) => {
      const mine = kind === "sheet" ? view === "schematic" : kind === this.#fileKind;
      if (shown !== thread || !mine || watching.get(hub) !== this) return;
      this.#set({ status: { kind: "loading", text: "" } });
      void this.start();
    });
    this.#offShowAsked = onShowAsked((asking, shown) => {
      if (asking === hub && shown === thread) this.#report();
    });
  }

  get #fileKind(): FileKind | null {
    return this.#view === "mech" ? "mech" : this.#view === "gerbers" ? null : "board";
  }

  get hub(): HubConnection {
    return this.#hub;
  }

  get thread(): string {
    return this.#thread;
  }

  /** Whether this view is a design file with earlier versions, which an agent edits. */
  get versioned(): boolean {
    return this.#view === "board" || this.#view === "schematic";
  }

  /** Names what is on show, for an engine that keeps a model of it. */
  get source(): string {
    return [this.#thread, this.#view, this.state.file].join("|");
  }

  get solid(): boolean {
    return this.#view === "3d" || this.#view === "mech";
  }

  /** A method, so the React Compiler cannot keep a closure over a replaced viewer. */
  readonly snapshot = (): ViewerState<Look> => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  #set(change: Partial<ViewerState<Look>>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** Calls `listener` with the place someone asked about, with what is there. */
  onMenu(listener: (spot: Spot) => void): () => void {
    this.#onMenu.add(listener);
    return () => this.#onMenu.delete(listener);
  }

  /** Calls `listener` after each drawing, when `toScreen` can answer otherwise. */
  onDraw(listener: () => void): () => void {
    this.#onDraw.add(listener);
    return () => this.#onDraw.delete(listener);
  }

  /** Where a place in millimetres is in the stage, in its own pixels. */
  toScreen(x: number, y: number): readonly [number, number] | null {
    return this.#engine?.toScreen([x, y]) ?? null;
  }

  /** Draws with the engine `create` makes until the answer is called. */
  mount(create: (events: DrawingEvents) => DrawingEngine<Look>): () => void {
    const engine = create({
      onPlot: (plot) => this.#plotDrawn(plot),
      onModel: (key) => this.#report(key),
      onStatus: (text, streaming) => {
        if (text && !streaming) this.#set({ status: { kind: "loading", text } });
        else this.#set({ status: { kind: "ready" }, note: text ? { text, warn: false } : null });
      },
      onFailure: (text) => this.#nothing(text),
      onPick: (hit, at) => void this.#pick(hit, at),
      onMenu: (hit, at) => {
        if (!this.versioned) return;
        void this.#pick(hit, at).then((spot) => {
          for (const listener of this.#onMenu) listener(spot);
        });
      },
      onOpen: (at) => {
        const on = sheetOn(this.#tree.sheets, this.state.sheet)?.file;
        const file = on === undefined ? undefined : sheetAt(this.#tree, on, at);
        if (file !== undefined) this.showSheet(file);
        return file !== undefined;
      },
      onUserMove: () => {
        if (this.state.follow === "on") void this.setFollow("pause");
      },
      onDraw: () => {
        for (const listener of this.#onDraw) listener();
      },
    });
    this.#engine = engine;
    engine.setTheme(this.#light, this.#backdrop);
    engine.setLook(this.state.look);
    return () => {
      engine.destroy();
      if (this.#engine === engine) this.#engine = undefined;
    };
  }

  setTheme(light: boolean, backdrop: Rgb): void {
    this.#light = light;
    this.#backdrop = backdrop;
    this.#engine?.setTheme(light, backdrop);
    if (this.state.layers) void this.layerAction();
  }

  /** Asks the hub for the view. The frames keep coming as the files change, until `stop`. */
  async start(fresh = false): Promise<void> {
    const watch = ++this.#watch;
    watching.set(this.#hub, this);
    this.#keys = null;
    this.#drawn = "";
    this.#early = [];
    if (fresh || this.state.status.kind !== "ready") {
      this.#set({ status: { kind: "loading", text: "" }, note: null });
    }
    try {
      const params: Record<string, unknown> = { thread: this.#thread, kind: this.#view };
      if (fresh) params.force = true;
      if (this.#view === "mech") {
        const file = await this.#readMechFiles();
        if (watch !== this.#watch || file === null) return;
        params.kind = "3d";
        params.path = file;
      } else {
        if (this.#view !== "gerbers") {
          const { path, tree } = await this.#readBoards();
          if (watch !== this.#watch) return;
          if (path) params.path = path;
          if (tree) params.tree = tree;
        }
        if (this.#view === "3d") {
          const kept = fresh ? "" : await this.#engine?.keptModel(this.source);
          if (watch !== this.#watch) return;
          if (kept) params.kept = kept;
        } else if (!fresh) {
          params.keptChunks = this.#engine?.keptChunks() ?? [];
        }
      }
      const { against } = this.state;
      if (fresh && against) {
        // A comparison has no way to ask for everything again; a hub that was told to stop sends it all.
        const nothing = { thread: this.#thread, kind: "", keptChunks: [] };
        await this.#hub.call("viewer.watch", nothing);
        if (watch !== this.#watch) return;
      }
      const reply = await (against
        ? this.#hub.call<{ readonly keys?: ReadonlyArray<string> }>("viewer.compare", {
            thread: this.#thread,
            kind: this.#view,
            commit: against.commit,
            bits: this.#bits,
            ...(params.path ? { path: params.path } : {}),
          })
        : this.#hub.call<{ readonly keys?: ReadonlyArray<string> }>("viewer.watch", params));
      if (watch !== this.#watch) return;
      this.#keys = new Set(reply.keys);
      this.#engine?.watching?.(this.#keys);
      for (const frame of this.#early.splice(0)) this.#receive(frame);
      void this.setFollow();
    } catch (error) {
      if (watch !== this.#watch) return;
      this.#early = [];
      this.#nothing(reasonOf(error));
    }
  }

  /** Marks what changed since `version`; null draws the design as it is now. */
  compare(version: DesignVersion | null): void {
    compareWith(this.#thread, this.#view, version);
  }

  /** A drawing on another tab takes the version up when it is next on show. */
  #compare(version: DesignVersion | null): void {
    if (version?.commit === this.state.against?.commit) return;
    this.#bits = 0;
    this.#present = 0;
    this.clearPick();
    this.#set({ against: version, status: { kind: "loading", text: "" }, note: null });
    if (watching.get(this.#hub) === this) void this.start();
  }

  /** Turns following the agent on or off. With no action it reads the setting and goes to a new edit. */
  async setFollow(action?: "on" | "off" | "pause"): Promise<void> {
    if (!this.versioned || !this.#hub.has("follow")) return;
    const watch = this.#watch;
    const reply = await this.#hub
      .call<FollowReply>("viewer.follow", { thread: this.#thread, ...(action ? { action } : {}) })
      .catch(() => null);
    if (!reply || watch !== this.#watch) return;
    const follow = reply.paused ? "paused" : reply.on ? "on" : "off";
    if (follow !== this.state.follow) this.#set({ follow });
    const { seq = 0, focus } = reply;
    if (follow !== "on" || focus?.page !== this.#view || seq <= this.#followed) return;
    const [x0, y0, x1, y1] = focus.box ?? [];
    if (x0 === undefined || y0 === undefined || x1 === undefined || y1 === undefined) return;
    this.#followed = seq;
    this.#engine?.zoomToBoxMm([x0, y0, x1, y1]);
  }

  stop(): void {
    this.#watch++;
    this.#keys = null;
    this.#early = [];
    if (watching.get(this.#hub) !== this) return;
    watching.delete(this.#hub);
    void this.#hub.call("viewer.watch", { thread: this.#thread, kind: "" }).catch(() => undefined);
  }

  dispose(): void {
    this.stop();
    this.#offPlot();
    this.#offSpotlight();
    this.#offShownFile();
    this.#offShowAsked();
    this.#offComparison();
  }

  // Files

  /** The file to watch for the board on show, and the schematic its sheets are of; "" follows the project. */
  async #readBoards(): Promise<{ readonly path: string; readonly tree: string }> {
    const {
      boards = [],
      cad = "",
      edaBackends = [],
      root = "",
      pcb = "",
      sch = "",
    } = await this.#hub.call<{
      readonly boards?: ReadonlyArray<BoardRow>;
      readonly cad?: string;
      readonly edaBackends?: ReadonlyArray<string>;
      readonly root?: string;
      readonly pcb?: string;
      readonly sch?: string;
    }>("viewer.files", { thread: this.#thread });
    const board = boardOn(boards, shownFile(this.#thread, "board"));
    this.#set({
      files: boards.map(({ value, label }) => ({ value, label, group: "" })),
      file: board?.value ?? "",
      source: cad,
      sources: edaBackends,
      sheet: shownFile(this.#thread, "sheet"),
      design: fileIn(
        root,
        this.#view === "schematic"
          ? shownFile(this.#thread, "sheet") || board?.sch || sch
          : board?.pcb || pcb,
      ),
    });
    if (this.#view !== "schematic") return { path: board?.pcb ?? "", tree: "" };
    const tree = board?.sch ?? "";
    return { path: shownFile(this.#thread, "sheet") || tree, tree };
  }

  async #readMechFiles(): Promise<string | null> {
    const { catalog } = await this.#hub.call<MechListReply>("mech.list", {
      thread: this.#thread,
      path: shownFile(this.#thread, "mech"),
    });
    const file = catalog?.rel ?? "";
    this.#set({ files: catalog?.parts ?? [], file, links: cadLinks(catalog?.links) });
    if (file === "") {
      const text = catalog?.empty || "No mechanical parts in this project";
      this.#nothing(text);
      return null;
    }
    if (catalog?.role === "broken") {
      this.#nothing(catalog.err || "This file could not be read");
      return null;
    }
    return file;
  }

  /** Draws the project's design from another source, for every thread of the project. */
  async setSource(source: string): Promise<void> {
    await this.#hub.call("viewer.eda", { thread: this.#thread, backend: source });
    this.#set({ status: { kind: "loading", text: "" } });
    await this.start();
  }

  /** Whether the program that made the design can open what is drawn. */
  get opensInEditor(): boolean {
    const { source, against } = this.state;
    return !this.#hub.pairedBrowser && !against && (source === "kicad" || source === "altium");
  }

  /** Whether SolidCraft can edit the part on show. */
  get editable(): boolean {
    return this.#view === "mech" && this.#hub.has("solidcraftWeb") && isCadFile(this.state.file);
  }

  async openInEditor(): Promise<void> {
    await this.#hub.call("kicad.open", { thread: this.#thread, key: this.#drawn });
  }

  showFile(file: string): void {
    if (this.#fileKind && file !== this.state.file) showFile(this.#thread, this.#fileKind, file);
  }

  /** Draws another sheet of the schematic; "" is its top sheet. */
  showSheet(file: string): void {
    showFile(this.#thread, "sheet", file === this.#tree.sheets[0]?.file ? "" : file);
  }

  // Frames

  #receive(frame: HubPlotFrame): void {
    if (watching.get(this.#hub) !== this) return;
    if (!(frame instanceof ArrayBuffer) && frame.t === "sheets") {
      const gen = Number(frame.gen);
      if (this.#view !== "schematic" || gen < this.#treeGen) return;
      this.#treeGen = gen;
      this.#tree = sheetTreeOf(frame.rows, frame.boxes);
      return this.#set({ sheets: this.#tree.sheets });
    }
    if (this.#keys === null) {
      // Frames can come before the answer that names their keys.
      this.#early.push(frame);
      return;
    }
    if (!(frame instanceof ArrayBuffer)) {
      if (frame.key === undefined || frame.none === undefined || !this.#keys.has(frame.key)) return;
      return this.#nothing(frame.none);
    }
    const key = plotKeyOf(new Uint8Array(frame));
    if (key !== null && this.#keys.has(key)) this.#engine?.frame(frame);
  }

  /** Says what is drawn, so an agent knows what the person sees. */
  #report(key = this.#drawn): void {
    if (key === "" || watching.get(this.#hub) !== this) return;
    this.#drawn = key;
    reportDrawing(this.#hub, this.#thread, {
      open: this.#view,
      key,
      ...(this.#view === "mech" ? { part: this.state.file } : {}),
    });
  }

  #nothing(text: string): void {
    const why = noDrawing(this.#view, text);
    this.#set({ status: { kind: "nothing", why } });
    reportFailure(this.#hub, this.#thread, this.#view, saidOf(why));
  }

  #plotDrawn({ key, note, warn, layers }: DrawnPlot): void {
    if (!this.#keys?.has(key)) return;
    this.#plotKey = key;
    if (this.solid) return;
    this.#set({ status: { kind: "ready" }, note: note ? { text: note, warn } : null });
    this.#report(key);
    void this.#spotlight();
    if (this.state.follow === "on") void this.setFollow();
    this.#colors = layers;
    let present = 0;
    for (const layer of layers.keys()) if (layer < 32) present = (present | (1 << layer)) >>> 0;
    if (present === this.#present) return;
    this.#present = present;
    void this.layerAction();
  }

  // Layers

  /** Changes the layers shown; the hub decides what that means. With no action it only reads. */
  async layerAction(action?: "toggle" | "pick" | "mode" | "reset", value = ""): Promise<void> {
    const reply = await this.#hub
      .call<LayersReply>("viewer.layers", {
        kind: this.#view,
        present: this.#present,
        off: this.#own,
        focus: this.#focus,
        ...(action ? { action, value } : {}),
      })
      .catch(() => null);
    if (!reply || !this.#engine) return;
    this.#own = reply.own;
    this.#focus = reply.focus;
    const bits = reply.layerBits ?? 0;
    if (this.state.against && bits !== this.#bits) {
      this.#bits = bits;
      void this.start();
    }
    this.#engine.setLayers({ off: reply.off, dim: reply.dim, lift: reply.lift ?? NO_LIFT });
    const rows = [...(reply.layerList ?? []), ...(reply.layerMarks ?? [])].flatMap((row) => {
      const color = this.#colors.get(row.layer);
      if (color === undefined) return [];
      const rgb = aeLayerSwatchRgb(this.#light, this.#plotKey, row.layer, color);
      return [
        {
          layer: row.layer,
          name: row.name,
          on: row.on !== false,
          focused: row.active === true,
          color: `#${(rgb & 0xffffff).toString(16).padStart(6, "0")}`,
        },
      ];
    });
    this.#set({
      layers:
        rows.length === 0
          ? null
          : {
              rows,
              mode: reply.layerModes ? (reply.layerMode ?? 0) : null,
              canReset: reply.layerReset === true,
            },
    });
  }

  // Picking

  /** Lights up what was pressed; the answer is where that was. */
  async #pick(hit: PickHit | null, [x, y]: readonly [number, number]): Promise<Spot> {
    const key = this.#plotKey;
    let spot: Spot = { x, y, layer: "", item: "" };
    if (!hit || !key) {
      this.clearPick();
      return spot;
    }
    const watch = this.#watch;
    try {
      const { info } = await this.#hub.call<{ readonly info?: string }>("viewer.info", {
        key,
        at: hit.at,
        idx: hit.idx,
      });
      const picked = pickedItemOf(info ?? "");
      if (watch !== this.#watch) return spot;
      if (!picked) {
        this.clearPick();
        return spot;
      }
      const fact = (name: string) => picked.facts.find((entry) => entry.name === name)?.value ?? "";
      spot = { x, y, layer: fact("layer"), item: fact("ref") || fact("symbol") };
      this.#set({ picked, pickedAt: spot });
      const probes = await Promise.all(
        probesOf(picked).map((probe) =>
          this.#hub.call<{ readonly matches?: Array<[number, number]> }>("viewer.probe", {
            key,
            ...probe,
          }),
        ),
      );
      if (watch !== this.#watch || this.state.picked !== picked) return spot;
      this.#engine?.setHighlights([
        [hit.at, hit.idx],
        ...probes.flatMap((probe) => probe.matches ?? []),
      ]);
    } catch {
      this.clearPick();
    }
    return spot;
  }

  /** Lights up and zooms to the parts another panel asked to see here. */
  async #spotlight(): Promise<void> {
    const wanted = spotlightOn(this.#thread, this.#view);
    const key = this.#plotKey;
    if (!wanted || !this.#engine || !key) return;
    const found = await Promise.all(
      wanted.refs.map((value) =>
        this.#hub
          .call<{ readonly matches?: Array<[number, number]> }>("viewer.probe", {
            key,
            name: "ref",
            value,
          })
          .catch(() => ({ matches: [] })),
      ),
    );
    if (wanted !== spotlightOn(this.#thread, this.#view) || key !== this.#plotKey) return;
    dropSpotlight(wanted);
    this.#set({ picked: null, pickedAt: null });
    this.#engine?.setHighlights(found.flatMap(({ matches }) => matches ?? []));
    if (wanted.box) this.#engine?.zoomToBoxMm(wanted.box);
    else this.#engine?.zoomToHighlights();
  }

  clearPick(): void {
    this.#engine?.setHighlights([]);
    if (this.state.picked) this.#set({ picked: null, pickedAt: null });
  }

  // Camera

  look(view: SolidViewName): void {
    this.#engine?.lookFrom(view);
  }

  /** Moves to a place, close enough to see what is around it. */
  lookAt({ x, y }: { readonly x: number; readonly y: number }): void {
    const around = this.#view === "board" ? 10 : 25;
    this.#engine?.zoomToBoxMm([x - around, y - around, x + around, y + around]);
  }

  fit(): void {
    this.#engine?.fit();
  }

  setLook(change: Partial<Look>): void {
    const look = { ...this.state.look, ...change };
    this.#engine?.setLook(look);
    this.#set({ look });
  }
}
