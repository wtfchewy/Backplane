/**
 * What a hub has to say on its own: that it restarts or runs in safe mode, an update, where its
 * assistant is, and its few questions. Kept for each paired hub, since a restart is said on a
 * connection that then closes.
 */
import type {
  HubConnection,
  HubFleet,
  HubHello,
  HubImportCard,
  HubMachinePrompt,
  HubPresence,
  HubStarOffer,
  HubUsageNotice,
} from "@t3tools/backplane/hub";
import { updateButton, type HubUpdate } from "@t3tools/backplane/update";

export interface HubSaid {
  /** On its way down, until it is connected again. */
  readonly restarting: string | null;
  /** It came back after a crash. */
  readonly back: string | null;
  readonly notice: NonNullable<HubHello["notice"]> | null;
  readonly importing: HubImportCard | null;
  readonly presence: HubPresence | null;
  readonly fleet: HubFleet | null;
  readonly update: HubUpdate | null;
  readonly machine: HubMachinePrompt | null;
  /** The token of the notice that commits are no longer pushed by themselves. */
  readonly pushes: string | null;
  readonly usage: HubUsageNotice | null;
  readonly star: HubStarOffer | null;
}

export type HubAsk =
  | { readonly kind: "machine"; readonly prompt: HubMachinePrompt }
  | { readonly kind: "import"; readonly card: HubImportCard }
  | { readonly kind: "pushes"; readonly token: string }
  | { readonly kind: "usage"; readonly notice: HubUsageNotice }
  | { readonly kind: "star"; readonly offer: HubStarOffer };

/** One question at a time, the most pressing first. */
export function askOf(said: HubSaid): HubAsk | null {
  if (said.machine) return { kind: "machine", prompt: said.machine };
  if (said.importing) return { kind: "import", card: said.importing };
  if (said.pushes !== null) return { kind: "pushes", token: said.pushes };
  if (said.usage) return { kind: "usage", notice: said.usage };
  return said.star ? { kind: "star", offer: said.star } : null;
}

const NOTHING: HubSaid = {
  restarting: null,
  back: null,
  notice: null,
  importing: null,
  presence: null,
  fleet: null,
  update: null,
  machine: null,
  pushes: null,
  usage: null,
  star: null,
};

/** A hub that stays away longer than this did not just restart. */
const RESTART_MS = 5 * 60_000;
const BACK_MS = 8_000;
const UPDATE_MS = 5 * 60_000;
const UPDATING_MS = 2_000;

type Hub = Pick<HubConnection, "hello" | "call" | "onNotice" | "onPush" | "onClose">;

export class HubSays {
  readonly #isActive: () => boolean;
  readonly #listeners = new Set<() => void>();
  #said: HubSaid = NOTHING;
  #hub: Hub | undefined;
  #restart: ReturnType<typeof setTimeout> | undefined;
  #back: ReturnType<typeof setTimeout> | undefined;
  #updates: ReturnType<typeof setTimeout> | undefined;
  #shown = new Set<string>();

  constructor(isActive: () => boolean) {
    this.#isActive = isActive;
  }

  readonly said = (): HubSaid => this.#said;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1 && this.#hub) this.#readUpdate(this.#hub);
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) clearTimeout(this.#updates);
    };
  };

  #set(change: Partial<HubSaid>): void {
    this.#said = { ...this.#said, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** Follows a new connection to the hub. */
  attach(hub: Hub): void {
    if (this.#hub === hub) return;
    this.#hub = hub;
    const current = () => this.#hub === hub;
    hub.onNotice((frame) => {
      if (frame.t === "hub.restarting") this.#restarts(frame.text);
      else if (frame.t === "migrating") this.#set({ importing: frame.card });
      else if (frame.t === "star") this.#set({ star: frame.offer });
      else if (frame.t === "telemetry.notice") this.#set({ usage: usable(frame.notice) });
    });
    hub.onPush((push) => {
      if (push.k === "presence") this.#set({ presence: (push.presence as HubPresence) ?? null });
      else if (push.k === "fleet") this.#set({ fleet: (push.fleet as HubFleet) ?? null });
      else if (push.k === "secondMachinePrompt") {
        this.#set({ machine: (push.secondMachinePrompt as HubMachinePrompt) ?? null });
      }
    });
    hub.onClose(() => {
      if (!current()) return;
      this.#hub = undefined;
      clearTimeout(this.#updates);
      // Nothing can be answered while it is away.
      this.#set({ ...NOTHING, restarting: this.#said.restarting });
    });
    void hub.hello.then(
      (hello) => {
        if (current()) this.#greeted(hub, hello);
      },
      () => undefined,
    );
  }

  #greeted(hub: Hub, hello: HubHello): void {
    clearTimeout(this.#restart);
    const back = hello.hubBack ? (JSON.parse(hello.hubBack) as { readonly text: string }) : null;
    this.#set({
      restarting: null,
      back: back?.text ?? null,
      notice: hello.notice?.text ? hello.notice : null,
      importing: hello.migrating?.card ?? null,
      presence: hello.presence ?? null,
      fleet: hello.fleet ?? null,
      machine: hello.secondMachinePrompt ?? null,
    });
    if (back) {
      clearTimeout(this.#back);
      this.#back = setTimeout(() => this.#set({ back: null }), BACK_MS);
    }
    const read = <T>(method: string, take: (answer: T) => Partial<HubSaid>) =>
      void hub.call<T>(method).then(
        (answer) => {
          if (this.#hub === hub) this.#set(take(answer));
        },
        // An older hub has no such notice.
        () => undefined,
      );
    read<{ readonly notice: HubUsageNotice | null }>("telemetry.notice", ({ notice }) => ({
      usage: usable(notice),
    }));
    read<{ readonly notice: { readonly token: string } | null }>(
      "gitpush.notice",
      ({ notice }) => ({ pushes: notice?.token || null }),
    );
    read<{ readonly offer: HubStarOffer | null }>("star.offer", ({ offer }) => ({ star: offer }));
    if (this.#listeners.size > 0) this.#readUpdate(hub);
  }

  #restarts(text: string): void {
    clearTimeout(this.#restart);
    this.#restart = setTimeout(() => this.#set({ restarting: null }), RESTART_MS);
    this.#set({ restarting: text });
  }

  #readUpdate(hub: Hub): void {
    clearTimeout(this.#updates);
    const again = () => {
      if (this.#hub !== hub || this.#listeners.size === 0) return;
      const button = updateButton(this.#said.update);
      const busy = button !== null && button.press === null;
      clearTimeout(this.#updates);
      this.#updates = setTimeout(() => this.#readUpdate(hub), busy ? UPDATING_MS : UPDATE_MS);
    };
    if (!this.#isActive()) return again();
    void hub
      .call<HubUpdate>("update.status")
      .then(
        (update) => {
          if (this.#hub === hub) this.#set({ update });
        },
        () => undefined,
      )
      .then(again);
  }

  #ask<T>(method: string, params: Record<string, unknown>): Promise<T> {
    return this.#hub
      ? this.#hub.call<T>(method, params)
      : Promise.reject(new Error("Not connected to the hub."));
  }

  async update(press: "app.update" | "update.now"): Promise<void> {
    const hub = this.#hub;
    this.#set({ update: await this.#ask<HubUpdate>(press, {}) });
    if (hub && this.#listeners.size > 0) this.#readUpdate(hub);
  }

  async dismissPresence(revision: string): Promise<void> {
    const { presence } = await this.#ask<{ readonly presence: HubPresence | null }>(
      "presence.act",
      { id: "dismiss", revision },
    );
    this.#set({ presence });
  }

  async answerMachine(mid: string, action: "allow_tools" | "not_now"): Promise<void> {
    const { prompt } = await this.#ask<{ readonly prompt?: HubMachinePrompt | null }>(
      "prompt.second_machine.act",
      { mid, action },
    );
    this.#set({ machine: prompt ?? null });
  }

  async answerImport(button: HubImportCard["buttons"][number]): Promise<void> {
    await this.#ask("onboard.act", { action: button.action, value: button.value });
    // A second import says so in its own frames.
    this.#set({ importing: null });
  }

  async closePushes(token: string): Promise<void> {
    await this.#ask("gitpush.notice.act", { token, action: "close" });
    this.#set({ pushes: null });
  }

  /** It is on the screen; the hub sends no usage data before. */
  usageShown(token: string): void {
    if (this.#shown.has(token)) return;
    this.#shown.add(token);
    this.#ask("telemetry.notice.act", { token, action: "shown" }).catch(() =>
      this.#shown.delete(token),
    );
  }

  async answerUsage(token: string, action: "close" | "off"): Promise<void> {
    await this.#ask("telemetry.notice.act", { token, action });
    this.#set({ usage: null });
  }

  async answerStar(token: string, action: "open" | "later" | "dismiss"): Promise<void> {
    await this.#ask("star.nudge", { token, action });
    this.#set({ star: null });
  }
}

const usable = (notice: HubUsageNotice | null): HubUsageNotice | null =>
  notice?.token && notice.text ? notice : null;
