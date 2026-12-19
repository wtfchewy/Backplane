/**
 * The browser page of one thread on one hub connection. The page runs on the hub's machine; this
 * shows its newest picture and sends what the person does to it, in order.
 */
import type { HubBrowserFrame, HubConnection } from "@t3tools/backplane/hub";
import { NO_TABS, tabsOf, type BrowserTab } from "./input";

export interface PageState {
  readonly url: string;
  readonly tabs: ReadonlyArray<BrowserTab>;
  /** The person drives the page; otherwise it is the agent's and only shown. */
  readonly driving: boolean;
  /** An object URL of the newest picture, or null before the first. */
  readonly picture: string | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly download: { readonly name: string; readonly url: string | null } | null;
}

const INITIAL: PageState = {
  ...NO_TABS,
  driving: false,
  picture: null,
  loading: false,
  error: null,
  download: null,
};

/** The hub draws the page for 2.5 s after each request for its picture. */
const LEASE_RENEW_MS = 2_000;
/** How long the progress bar may run when a page never reports that it changed. */
const LOADING_LIMIT_MS = 10_000;
/** A picture this soon after the press is still of the page that is left. */
const REDRAW_AFTER_MS = 600;

export class BrowserPage {
  state: PageState = INITIAL;
  readonly #hub: HubConnection;
  readonly #thread: string;
  readonly #listeners = new Set<() => void>();
  #queue: Promise<unknown> = Promise.resolve();
  #shown: AbortController | null = null;
  #fetching = false;
  #fetchAgain = false;
  #loadingSince = 0;
  #loadingTimer: ReturnType<typeof setTimeout> | undefined;
  #size = "";

  constructor(hub: HubConnection, thread: string) {
    this.#hub = hub;
    this.#thread = thread;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /**
   * A method and not `() => page.state` where it is used: the React Compiler keeps such a closure
   * while `page.state` stays the same, so it would go on reading a page that was replaced.
   */
  readonly snapshot = (): PageState => this.state;

  /** Watches the page until the returned function is called. */
  show(): () => void {
    const shown = new AbortController();
    this.#shown = shown;
    const stopFrames = this.#hub.onBrowser((frame) => this.#frame(frame));
    const subscription = this.#hub
      .call<{ readonly sub: number; readonly tabs: string; readonly drive: string }>("subscribe", {
        topic: "browser",
        thread: this.#thread,
      })
      .then(
        ({ sub, tabs, drive }) => {
          if (!shown.signal.aborted) this.#page(tabs, drive);
          return sub;
        },
        (error: unknown) => {
          if (!shown.signal.aborted) this.#failed(error);
          return null;
        },
      );
    void this.#picture();
    const lease = setInterval(() => {
      if (!document.hidden) void this.#picture();
    }, LEASE_RENEW_MS);
    return () => {
      shown.abort();
      if (this.#shown === shown) this.#shown = null;
      stopFrames();
      clearInterval(lease);
      clearTimeout(this.#loadingTimer);
      void subscription.then((sub) => {
        if (sub !== null) void this.#hub.call("unsubscribe", { sub }).catch(() => undefined);
      });
    };
  }

  dispose(): void {
    if (this.state.picture) URL.revokeObjectURL(this.state.picture);
    this.state = INITIAL;
  }

  takeOver(): Promise<boolean> {
    return this.#do("takeover", {}, true);
  }

  handBack(): Promise<boolean> {
    return this.#do("handback", {}, false);
  }

  async navigate(url: string): Promise<void> {
    if (!this.state.driving && !(await this.takeOver())) return;
    this.#loads();
    await this.#do("navigate", { url });
  }

  go(command: "back" | "forward" | "reload"): void {
    this.#loads();
    void this.#do("toolbar", { command }, true);
  }

  /** Resolves once the new tab is the one shown, so its empty address can be typed over. */
  async newTab(): Promise<void> {
    const before = this.state.tabs.length;
    if (!(await this.#do("toolbar", { command: "tabs", new: true }, true))) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        if (this.state.tabs.length <= before) return;
        stop();
        resolve();
      };
      const stop = this.subscribe(done);
      done();
    });
  }

  tab(action: { selectId: string } | { closeId: string }): void {
    void this.#do("toolbar", { command: "tabs", ...action }, true);
  }

  click(point: { readonly x: number; readonly y: number }): void {
    void this.#do("click", point);
  }

  scroll(dx: number, dy: number): void {
    void this.#do("scroll", { dx, dy });
  }

  type(text: string): void {
    void this.#do("type", { text });
  }

  press(key: string): void {
    void this.#do("press", { key });
  }

  /** The text selected on the page, or null when the hub does not give it. */
  async selection(op: "copy" | "cut"): Promise<string | null> {
    const reply = await this.#send<{ readonly text?: string }>(op, {});
    return reply?.text ? reply.text : null;
  }

  /** The page takes the size of the pane that shows it. */
  resize(width: number, height: number): void {
    // A paired browser may not size the page of the machine it was paired with.
    if (this.#hub.pairedBrowser) return;
    const size = { width: Math.round(width), height: Math.round(height) };
    const name = `${size.width}x${size.height}`;
    if (name === this.#size || size.width < 64 || size.height < 64) return;
    this.#size = name;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio));
    void this.#hub
      .call("browser", { thread: this.#thread, op: "viewport", ...size, dpr })
      .then(() => this.#picture())
      .catch(() => undefined);
  }

  clearError(): void {
    this.#set({ error: null });
  }

  clearDownload(): void {
    this.#set({ download: null });
  }

  async #do(op: string, params: Record<string, unknown>, driving?: boolean): Promise<boolean> {
    if ((await this.#send(op, params)) === null) return false;
    if (driving !== undefined) this.#set({ driving });
    void this.#picture();
    return true;
  }

  /** Runs after everything sent before it; a refusal is shown, and answers null. */
  #send<T = object>(op: string, params: Record<string, unknown>): Promise<T | null> {
    const run = this.#queue.then(async () => {
      try {
        const reply = await this.#hub.call<T>("browser", { thread: this.#thread, op, ...params });
        if (this.state.error !== null) this.#set({ error: null });
        return reply;
      } catch (error) {
        this.#failed(error);
        return null;
      }
    });
    this.#queue = run;
    return run;
  }

  #frame(frame: HubBrowserFrame): void {
    if (frame.t === "info") {
      const tabs = frame.info[`browser.tabs.${this.#thread}`];
      const drive = frame.info[`drive.${this.#thread}`];
      this.#page(typeof tabs === "string" ? tabs : null, typeof drive === "string" ? drive : null);
      return;
    }
    if (frame.bot !== this.#thread) return;
    if (frame.t === "shot") {
      // An address that does not change only shows by the page being drawn again.
      if (this.state.loading && Date.now() - this.#loadingSince > REDRAW_AFTER_MS)
        this.#set({ loading: false });
      return void this.#picture();
    }
    if (frame.error || !frame.id) {
      this.#set({ download: { name: frame.name, url: null } });
    } else {
      const url = `/browser-download?${new URLSearchParams({ id: frame.id })}`;
      this.#set({ download: { name: frame.name, url } });
    }
  }

  #page(tabs: string | null, drive: string | null): void {
    if (tabs !== null) {
      const next = tabsOf(tabs);
      this.#set({ ...next, loading: this.state.loading && next.url === this.state.url });
    }
    if (drive !== null) this.#set({ driving: drive !== "" });
  }

  #loads(): void {
    this.#loadingSince = Date.now();
    this.#set({ loading: true });
    clearTimeout(this.#loadingTimer);
    this.#loadingTimer = setTimeout(() => this.#set({ loading: false }), LOADING_LIMIT_MS);
  }

  /** Reads the newest picture; a call made while one is read reads once more after it. */
  async #picture(): Promise<void> {
    const signal = this.#shown?.signal;
    if (!signal) return;
    if (this.#fetching) {
      this.#fetchAgain = true;
      return;
    }
    this.#fetching = true;
    const blob = await fetch(`/bots/${encodeURIComponent(this.#thread)}/screen.jpg`, {
      cache: "no-store",
      signal,
    }).then(
      (response) => (response.ok ? response.blob() : null),
      () => null,
    );
    this.#fetching = false;
    if (blob && !signal.aborted) {
      const previous = this.state.picture;
      this.#set({ picture: URL.createObjectURL(blob) });
      if (previous) URL.revokeObjectURL(previous);
    }
    if (this.#fetchAgain) {
      this.#fetchAgain = false;
      void this.#picture();
    }
  }

  #failed(error: unknown): void {
    this.#set({ error: error instanceof Error ? error.message : String(error), loading: false });
  }

  #set(change: Partial<PageState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.#listeners) listener();
  }
}
