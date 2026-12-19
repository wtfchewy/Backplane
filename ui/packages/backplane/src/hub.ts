/**
 * One data/1 connection to the Backplane hub (docs/PHONE-DATA.md).
 *
 * It does not reconnect: the UI's connection supervisor opens a new session when this one
 * closes, so a hub connection lives exactly as long as the session it serves.
 */

import { hubAddress } from "@t3tools/shared/hubAddress";

import { openSocket } from "./host.ts";
import type { MouseSettings } from "./mouse.ts";

export interface HubProject {
  readonly id: string;
  readonly title: string;
  readonly root: string;
  readonly origin?: string;
  readonly updatedAt: number;
  readonly icon?: string;
  readonly color?: string;
  readonly css?: string;
  readonly gone?: boolean;
}

export type HubThreadState = "idle" | "working" | "asking" | "failed";

export interface HubThread {
  readonly id: string;
  readonly project: string;
  readonly title: string;
  readonly state: HubThreadState;
  readonly updatedAt: number;
  readonly pinned: boolean;
  readonly pinOrder?: number;
  readonly settled: boolean;
  readonly settledAt?: number;
  readonly archived: boolean;
  readonly snoozedUntil?: number;
  readonly provider: string;
  readonly model: string;
  readonly effort?: string;
  readonly speed?: string;
  readonly runtime?: string;
  readonly preview?: string;
  readonly waiting: number;
  readonly status?: string;
  readonly parent?: string;
  /** The swarm it is a member of: a room's id. */
  readonly swarm?: string;
  readonly forkOf?: string;
  /** Its own checkout; a thread without one works in the project's folder. */
  readonly worktree?: string;
  readonly branch?: string;
  /** Left out while the agent does not plan first. */
  readonly planMode?: {
    readonly phase: string;
    readonly interaction: string;
    readonly once: boolean;
    /** A proposed plan waits for an answer. */
    readonly pending: boolean;
  };
}

export interface HubAsk {
  readonly id: string;
  readonly kind?: string;
  readonly head?: string | null;
  readonly state: "open" | "answered";
  readonly question: string;
  readonly options?: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly description?: string;
  }>;
  readonly allowOther?: boolean;
  readonly answered?: string;
}

export interface HubEntry {
  readonly id: string;
  readonly kind: "user" | "assistant" | "tool" | "ask" | "note" | "step" | "handoff" | "term";
  readonly text: string;
  readonly at: number;
  readonly clientId?: string;
  readonly agentOnly?: boolean;
  /** A note that is a message from someone else (a bot, a room, another thread) and starts a turn. */
  readonly incoming?: boolean;
  readonly live?: boolean;
  readonly label?: string;
  readonly tone?: string;
  readonly tool?: {
    readonly name: string;
    readonly summary: string;
    readonly state: "running" | "done" | "failed";
  };
  readonly ask?: HubAsk;
  /** The message this one answers, with the first line of it. */
  readonly replyTo?: { readonly id: string; readonly quote: string };
  /** The words of the text that name something of the hub's: a thread, a skill, a model. */
  readonly refs?: ReadonlyArray<{
    readonly word: string;
    readonly kind: string;
    readonly id?: string;
    readonly label?: string;
  }>;
  /** Pictures and short videos, read by id. */
  readonly attachments?: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly mime: string;
    readonly bytes?: number;
  }>;
  /** Other files, read by path. */
  readonly attached?: ReadonlyArray<{
    readonly name: string;
    readonly path: string;
    readonly bytes?: number;
  }>;
  /** What the composer put under the text for the agent (messageContext.ts). */
  readonly context?: string;
  readonly restore?: { readonly turn: number; readonly commit: string; readonly info: string };
  /** The pictures a reply names, in the reply's own spelling; read with `message.image`. */
  readonly images?: ReadonlyArray<string>;
  /** News a bot passed on, drawn as a card instead of its text. */
  readonly push?: HubNews;
  /** Work another thread handed to this one, drawn as a card. */
  readonly handoff?: HubHandoff;
  /** A terminal the agent opened. */
  readonly term?: { readonly key: string; readonly title: string; readonly cmd: string };
  /** The files a reply names that the hub serves. */
  readonly files?: ReadonlyArray<{
    readonly path: string;
    readonly name: string;
    readonly size?: number;
    /** "view" when a message's link to it opens here; "download" when only a copy is of use. */
    readonly open: string;
  }>;
}

export interface HubHandoff {
  /** The thread it came from. */
  readonly from: string;
  readonly title: string;
  readonly note?: string;
  readonly summary: string;
  readonly refs?: ReadonlyArray<{
    readonly kind: string;
    readonly label: string;
    readonly url: string;
  }>;
  /** Set when the thread came from another machine. */
  readonly from_machine?: string;
  readonly git_branch?: string;
  readonly git_status?: string;
  readonly patch_path?: string;
}

/** Every word is the hub's; the `Md` fields are the same words as Markdown. */
export interface HubNews {
  readonly urgent?: boolean;
  readonly acked?: boolean;
  readonly items: ReadonlyArray<{
    readonly kind: string;
    readonly badge?: string;
    readonly tone?: string;
    readonly source?: string;
    readonly checks?: string;
    readonly title: string;
    readonly body?: string;
    readonly next?: string;
    readonly titleMd?: string;
    readonly bodyMd?: string;
    /** There when the body is long enough to fold. */
    readonly previewMd?: string;
    readonly nextMd?: string;
    readonly links?: ReadonlyArray<{ readonly label: string; readonly url: string }>;
    readonly refLabel?: string;
    readonly refUrl?: string;
  }>;
}

export interface HubChoice {
  readonly label: string;
  readonly value: string;
  readonly on?: boolean;
  readonly note?: string;
  readonly speeds?: ReadonlyArray<HubChoice>;
}

export interface HubAgent {
  readonly models: ReadonlyArray<HubChoice>;
  readonly efforts: ReadonlyArray<HubChoice>;
  readonly speeds: ReadonlyArray<HubChoice>;
  readonly ok: boolean;
  readonly why: string;
}

/** Shown while no agent on this hub is installed and signed in. */
export interface HubProviderNotice {
  readonly reason: string;
  readonly head: string;
  readonly text: string;
  readonly button: string;
}

const PROVIDER_NOTICE_KEY = "provider.notice";

export type HubInfo = Readonly<Record<string, unknown>>;

/** A line the hub hands a client to say from its own words (docs/PHONE-DATA.md). */
export interface HubLine {
  readonly label_key: string;
  readonly args: ReadonlyArray<HubLineArg>;
}

export interface HubLineArg {
  readonly k: string;
  readonly v: string | number;
  /** How to write a number: "time" and "datetime" are unix milliseconds. */
  readonly as?: string;
}

/** Where the linked machines' versions stand. */
export interface HubFleet extends HubLine {
  readonly tone: string;
  /** Every machine is on one version: nothing to say. */
  readonly calm?: boolean;
}

/** Where the assistant lives, and what is wrong with that. */
export interface HubPresence extends HubLine {
  readonly state: string;
  readonly tone: string;
  /** There is something to say now. */
  readonly attention: boolean;
  readonly allowed_actions: ReadonlyArray<{ readonly id: string }>;
  readonly revision: string;
}

/** Whether an assistant may use its tools on another machine it was linked with. */
export interface HubMachinePrompt extends HubLine {
  readonly target_mid: string;
}

export interface HubHello {
  /** The machine's own id, kept in its home folder. */
  readonly id?: string;
  /** `macos`, `linux` or `windows`. */
  readonly os?: string;
  readonly name: string;
  readonly version: string;
  readonly epoch: string;
  readonly features?: ReadonlyArray<string>;
  /** This browser was paired from another device, so the hub refuses it some methods. */
  readonly pairedBrowser?: boolean;
  readonly noProvider?: HubProviderNotice | null;
  /** Something about the hub itself the person should know, such as safe mode; no text when all is well. */
  readonly notice?: { readonly text: string; readonly tone: string } | null;
  /** JSON text saying the hub came back after a crash, empty otherwise. */
  readonly hubBack?: string;
  /** An import that runs, or whose result the person has not seen. */
  readonly migrating?: { readonly card: HubImportCard | null } | null;
  readonly secondMachinePrompt?: HubMachinePrompt | null;
  /** Null for one machine. */
  readonly fleet?: HubFleet | null;
  readonly presence?: HubPresence | null;
  /** Starred models, as `provider/model`. */
  readonly favoriteModels?: ReadonlyArray<string>;
  /** What the mouse does over a drawing (`viewers/mouse.ts`). */
  readonly mouse?: MouseSettings;
  /** Where new threads work: `local` edits the project in place, `auto` gives each its own checkout. */
  readonly threadEnv?: string;
  readonly commands?: ReadonlyArray<{
    readonly word: string;
    readonly label: string;
    readonly desc: string;
  }>;
}

export type HubPush = { readonly sub?: number | string; readonly k: string } & Readonly<
  Record<string, unknown>
>;

/** A viewer frame in words: there is nothing to draw, and why. */
export interface HubPlotNote {
  readonly t: "plot";
  readonly key?: string;
  readonly none?: string;
  readonly retryable?: boolean;
}

/** The sheets of the schematic being watched (`sheetTreeOf`); a later one has a higher `gen`. */
export interface HubSheets {
  readonly t: "sheets";
  readonly gen: string;
  readonly rows: string;
  readonly boxes: string;
}

export type HubPlotFrame = ArrayBuffer | HubPlotNote | HubSheets;

/** What the hub heard of a dictation, sent to the connection that started it. */
export interface HubVoiceFrame {
  readonly t: "voice";
  readonly thread: string;
  readonly ev: string;
  readonly [key: string]: unknown;
}

/** A frame about a thread's browser page: its tabs and driver, a new picture of it, or a download. */
export type HubBrowserFrame =
  | { readonly t: "info"; readonly info: Readonly<Record<string, unknown>> }
  | { readonly t: "shot"; readonly bot: string }
  | {
      readonly t: "browser.download";
      readonly bot: string;
      readonly name: string;
      readonly id?: string;
      readonly error?: string;
    };

export type HubNoticeFrame =
  | { readonly t: "star"; readonly offer: HubStarOffer | null }
  | { readonly t: "hub.restarting"; readonly text: string }
  | { readonly t: "migrating"; readonly card: HubImportCard | null }
  | { readonly t: "telemetry.notice"; readonly notice: HubUsageNotice | null }
  /** Someone quit Backplane from its menu bar or tray icon. */
  | { readonly t: "tray.quit" }
  | HubNote;

/** A word for the person, sent to the window they used last. */
export interface HubNote {
  readonly t: "notify";
  readonly kind: string;
  readonly thread: string;
  readonly title: string;
  readonly body: string;
}

/** Said once: what usage data the hub sends. It sends none before this was on a screen. */
export interface HubUsageNotice {
  readonly token: string;
  readonly text: string;
  readonly off: string;
  readonly settings: string;
}

/** What to show of an older Backplane's work coming across. */
export interface HubImportCard {
  readonly state: "running" | "done" | "failed";
  readonly title: string;
  readonly body: string;
  readonly pct: number | null;
  readonly lines: ReadonlyArray<string>;
  readonly buttons: ReadonlyArray<{
    readonly label: string;
    readonly action: string;
    readonly value: string;
    readonly on: boolean;
  }>;
}

export interface HubStarOffer {
  readonly token: string;
  readonly text: string;
  readonly url: string;
  readonly label: string;
  readonly repo: string;
  readonly why: string;
}

export class HubCallError extends Error {
  override readonly name = "HubCallError";
  readonly code: string | undefined;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

const CALL_TIMEOUT_MS = 30_000;
/** The hub beats every 15 s; silence for three beats means the socket is dead. */
const SILENCE_LIMIT_MS = 45_000;

interface PendingCall {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

interface HubRefusal {
  readonly message?: string;
  readonly code?: string;
}

function errorFromReply(error: unknown): HubCallError {
  // A refusal with no words reaches here as null, or as the text of one.
  const detail = typeof error === "string" ? { message: error } : (error as HubRefusal | null);
  const message = detail?.message && detail.message !== "null" ? detail.message : null;
  return new HubCallError(message ?? "The hub refused this request.", detail?.code);
}

export interface HubRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

export class HubConnection {
  readonly #socket: WebSocket;
  readonly #pending = new Map<number, PendingCall>();
  readonly #pushListeners = new Set<(push: HubPush) => void>();
  readonly #closeListeners = new Set<() => void>();
  readonly #plotListeners = new Set<(frame: HubPlotFrame) => void>();
  readonly #voiceListeners = new Set<(frame: HubVoiceFrame) => void>();
  readonly #providerListeners = new Set<() => void>();
  readonly #noticeListeners = new Set<(frame: HubNoticeFrame) => void>();
  readonly #browserListeners = new Set<(frame: HubBrowserFrame) => void>();
  readonly #infoListeners = new Set<(info: HubInfo) => void>();
  #providerNotice: HubProviderNotice | null = null;
  #features: ReadonlySet<string> = new Set();
  #nextId = 1;
  #closed = false;
  #pairedBrowser = false;
  #commands: NonNullable<HubHello["commands"]> = [];
  #silence: ReturnType<typeof setTimeout> | undefined;
  readonly hello: Promise<HubHello>;
  /** Where the hub answers plain requests, and as whom. A browser's go to its page's own hub. */
  readonly #address: string;
  readonly #token: string | null;

  constructor(url: string) {
    const socket = new URL(url);
    this.#token = socket.searchParams.get("token");
    this.#address = this.#token === null ? "" : hubAddress(socket);
    this.#socket = openSocket(url);
    this.#socket.binaryType = "arraybuffer";
    this.hello = new Promise<HubHello>((resolve, reject) => {
      this.#closeListeners.add(() => reject(new HubCallError("The hub closed the connection.")));
      this.#socket.addEventListener("message", (event) => {
        this.#heard();
        // The only binary frames are the viewers' plots and meshes.
        if (typeof event.data !== "string") return this.#plot(event.data as ArrayBuffer);
        const frame = JSON.parse(event.data) as { readonly t: string } & Record<string, unknown>;
        if (frame.t === "reply") this.#settle(frame);
        else if (frame.t === "hello") {
          this.#pairedBrowser = frame.pairedBrowser === true;
          this.#features = new Set((frame as unknown as HubHello).features);
          this.#commands = (frame as unknown as HubHello).commands ?? [];
          this.#providersAre((frame as unknown as HubHello).noProvider ?? null);
          resolve(frame as unknown as HubHello);
        } else if (frame.t === "plot" || frame.t === "sheets") {
          this.#plot(frame as unknown as HubPlotNote | HubSheets);
        } else if (frame.t === "voice") {
          for (const listener of this.#voiceListeners) listener(frame as unknown as HubVoiceFrame);
        } else if (frame.t === "info") {
          const notice = (frame.info as Readonly<Record<string, unknown>>)[PROVIDER_NOTICE_KEY];
          if (typeof notice === "string")
            this.#providersAre(notice ? (JSON.parse(notice) as HubProviderNotice) : null);
          this.#browser(frame as unknown as HubBrowserFrame);
          for (const listener of this.#infoListeners) listener(frame.info as HubInfo);
        } else if (frame.t === "shot" || frame.t === "browser.download") {
          this.#browser(frame as unknown as HubBrowserFrame);
        } else if (
          frame.t === "star" ||
          frame.t === "hub.restarting" ||
          frame.t === "migrating" ||
          frame.t === "telemetry.notice" ||
          frame.t === "tray.quit" ||
          frame.t === "notify"
        ) {
          for (const listener of this.#noticeListeners)
            listener(frame as unknown as HubNoticeFrame);
        } else if (frame.t === "d") {
          for (const listener of this.#pushListeners) listener(frame as unknown as HubPush);
        }
      });
    });
    // A connection that fails before anyone awaits `hello` is reported through `onClose`.
    this.hello.catch(() => undefined);
    this.#socket.addEventListener("close", () => this.#finish());
    this.#socket.addEventListener("error", () => this.close());
    this.#heard();
  }

  /** What a request to one of the hub's paths is sent with. */
  request(path: string): HubRequest {
    return {
      url: `${this.#address}${path}`,
      headers: this.#token === null ? {} : { Authorization: `Bearer ${this.#token}` },
    };
  }

  /**
   * An address a picture or a video view can load by itself. A browser's cookie goes with it;
   * elsewhere the hub signs it for that one file.
   */
  async fileLink(path: string): Promise<string> {
    if (this.#token === null) return path;
    return (await this.call<{ readonly path: string }>("file.link", { path })).path;
  }

  /** Known once `hello` has come, which is before any control of the app shows. */
  get pairedBrowser(): boolean {
    return this.#pairedBrowser;
  }

  #providersAre(notice: HubProviderNotice | null): void {
    if (this.#providerNotice === notice) return;
    this.#providerNotice = notice;
    for (const listener of this.#providerListeners) listener();
  }

  /** Why no message can be sent yet, or null once an agent is connected. */
  get providerNotice(): HubProviderNotice | null {
    return this.#providerNotice;
  }

  onProviderNotice(listener: () => void): () => void {
    this.#providerListeners.add(listener);
    return () => this.#providerListeners.delete(listener);
  }

  /** The words the composer runs through `composer.run` and never sends as a message. */
  get commands(): NonNullable<HubHello["commands"]> {
    return this.#commands;
  }

  has(feature: string): boolean {
    return this.#features.has(feature);
  }

  call<T>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = CALL_TIMEOUT_MS,
  ): Promise<T> {
    if (this.#closed) return Promise.reject(new HubCallError("Not connected to the hub."));
    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new HubCallError(`The hub did not answer ${method} in time.`));
      }, timeoutMs);
      this.#pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      this.#socket.send(JSON.stringify({ id, m: method, p: params }));
    });
  }

  onPush(listener: (push: HubPush) => void): () => void {
    this.#pushListeners.add(listener);
    return () => this.#pushListeners.delete(listener);
  }

  onPlot(listener: (frame: HubPlotFrame) => void): () => void {
    this.#plotListeners.add(listener);
    return () => this.#plotListeners.delete(listener);
  }

  onVoice(listener: (frame: HubVoiceFrame) => void): () => void {
    this.#voiceListeners.add(listener);
    return () => this.#voiceListeners.delete(listener);
  }

  onNotice(listener: (frame: HubNoticeFrame) => void): () => void {
    this.#noticeListeners.add(listener);
    return () => this.#noticeListeners.delete(listener);
  }

  onBrowser(listener: (frame: HubBrowserFrame) => void): () => void {
    this.#browserListeners.add(listener);
    return () => this.#browserListeners.delete(listener);
  }

  /** Values the hub keeps and sends again whenever one changes, each JSON or plain text. */
  onInfo(listener: (info: HubInfo) => void): () => void {
    this.#infoListeners.add(listener);
    return () => this.#infoListeners.delete(listener);
  }

  onClose(listener: () => void): () => void {
    if (this.#closed) listener();
    else this.#closeListeners.add(listener);
    return () => this.#closeListeners.delete(listener);
  }

  close(): void {
    this.#socket.close();
    this.#finish();
  }

  #plot(frame: HubPlotFrame): void {
    for (const listener of this.#plotListeners) listener(frame);
  }

  #browser(frame: HubBrowserFrame): void {
    for (const listener of this.#browserListeners) listener(frame);
  }

  #settle(frame: Record<string, unknown>): void {
    const call = this.#pending.get(frame.id as number);
    if (!call) return;
    this.#pending.delete(frame.id as number);
    clearTimeout(call.timer);
    if (frame.ok === true) call.resolve(frame.result);
    else call.reject(errorFromReply(frame.error));
  }

  #heard(): void {
    clearTimeout(this.#silence);
    this.#silence = setTimeout(() => this.close(), SILENCE_LIMIT_MS);
  }

  #finish(): void {
    if (this.#closed) return;
    this.#closed = true;
    clearTimeout(this.#silence);
    for (const call of this.#pending.values()) {
      clearTimeout(call.timer);
      call.reject(new HubCallError("The hub closed the connection."));
    }
    this.#pending.clear();
    for (const listener of this.#closeListeners) listener();
    this.#closeListeners.clear();
    this.#pushListeners.clear();
    this.#plotListeners.clear();
    this.#voiceListeners.clear();
    this.#browserListeners.clear();
    this.#infoListeners.clear();
    this.#noticeListeners.clear();
  }
}
