/**
 * What the hub publishes about a thread's KiCad project: its checks, parts, lifecycle and fab.
 *
 * The hub keeps publishing while someone asks, so one `Design` is shared by everything on screen
 * that shows the same thread, and asks again before the hub stops.
 */
import type { HubConnection, HubInfo } from "../hub.ts";
import { boardOn, onShownFile, shownFile, type BoardRow } from "./shownFile.ts";
import type { DesignPanelId } from "../views.ts";

export interface DesignState {
  /** The project's `.kicad_pro`, or "" until the hub has named it. */
  readonly project: string;
  readonly panels: Readonly<Partial<Record<DesignPanelId, unknown>>>;
  readonly error: string | null;
}

interface WatchReply {
  readonly digest?: string;
  readonly project?: string;
  readonly data?: DesignState["panels"];
}

const EMPTY: DesignState = { project: "", panels: {}, error: null };
/** The hub stops following a project ten minutes after it was last asked. */
const WATCH_AGAIN_MS = 5 * 60_000;

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const valueOf = (raw: unknown): unknown => {
  if (typeof raw !== "string") return raw ?? undefined;
  if (raw === "") return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

/** The panel values an info frame carries for one project: `mgmt.<panel>.<digest>`. */
export function panelsIn(info: HubInfo, digest: string): DesignState["panels"] {
  const found: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(info)) {
    const [area, panel, owner] = key.split(".");
    if (area === "mgmt" && panel && panel !== "state" && owner === digest) {
      found[panel] = valueOf(raw);
    }
  }
  return found;
}

export class Design {
  readonly #hub: HubConnection;
  readonly #thread: string;
  readonly #listeners = new Set<() => void>();
  readonly #onIdle: () => void;
  #state = EMPTY;
  #digest = "";
  #early: Array<HubInfo> = [];
  #offInfo: (() => void) | undefined;
  #offBoard: (() => void) | undefined;
  /** Counts asks, so the answer about a board no longer on show is dropped. */
  #asked = 0;
  #again: ReturnType<typeof setInterval> | undefined;

  constructor(hub: HubConnection, thread: string, onIdle: () => void) {
    this.#hub = hub;
    this.#thread = thread;
    this.#onIdle = onIdle;
  }

  readonly snapshot = (): DesignState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) this.#start();
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) this.#stop();
    };
  };

  #start(): void {
    this.#offInfo = this.#hub.onInfo((info) => this.#heard(info));
    this.#offBoard = onShownFile((thread, kind) => {
      if (thread !== this.#thread || kind !== "board") return;
      this.#digest = "";
      this.#set(EMPTY);
      void this.#watch();
    });
    this.#again = setInterval(() => void this.#watch(), WATCH_AGAIN_MS);
    void this.#watch();
  }

  #stop(): void {
    this.#offInfo?.();
    this.#offBoard?.();
    clearInterval(this.#again);
    this.#onIdle();
  }

  async #watch(): Promise<void> {
    const asked = ++this.#asked;
    try {
      const files = await this.#hub.call<{
        readonly pro?: string;
        readonly pcb?: string;
        readonly sch?: string;
        readonly boards?: ReadonlyArray<BoardRow>;
      }>("viewer.files", { thread: this.#thread });
      if (asked !== this.#asked) return;
      const board = boardOn(files.boards ?? [], shownFile(this.#thread, "board"));
      const own = files.pro || files.pcb || files.sch;
      const file = board && !board.default ? board.project : own;
      if (!file) return this.#set(EMPTY);
      const reply = await this.#hub.call<WatchReply>("mgmt.watch", { project: file });
      if (asked !== this.#asked) return;
      this.#digest = reply.digest ?? "";
      const panels = { ...this.#state.panels, ...reply.data };
      this.#set({ project: reply.project || file, panels, error: null });
      for (const info of this.#early.splice(0)) this.#heard(info);
    } catch (error) {
      if (asked !== this.#asked) return;
      this.#set({ ...this.#state, error: reasonOf(error) });
    }
  }

  #heard(info: HubInfo): void {
    // A value can come before the answer that says which project is this one.
    if (this.#digest === "") return void this.#early.push(info);
    const found = panelsIn(info, this.#digest);
    if (Object.keys(found).length === 0) return;
    this.#set({ ...this.#state, panels: { ...this.#state.panels, ...found } });
  }

  #set(state: DesignState): void {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }
}

const designs = new WeakMap<HubConnection, Map<string, Design>>();

export function designOf(hub: HubConnection, thread: string): Design {
  let held = designs.get(hub);
  if (!held) {
    held = new Map();
    designs.set(hub, held);
  }
  const open = held.get(thread);
  if (open) return open;
  const design = new Design(hub, thread, () => {
    if (held.get(thread) === design) held.delete(thread);
  });
  held.set(thread, design);
  return design;
}
