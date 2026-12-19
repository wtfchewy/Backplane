/** One page of the hub's settings, kept current while it is open. */
import type { HubConnection } from "./hub.ts";
import type {
  HubDrafts,
  HubSettingsAnswer,
  HubSettingsMenuPage,
  HubSettingsPage,
} from "./settingsRows.ts";

/** Installs, sign-ins and links move on without a push, so an open page asks again. */
const REFRESH_MS = 2_000;

export interface HubPress {
  readonly action: string;
  readonly value: string;
  /** What is typed on the page, by field name. Vault fields are not in it. */
  readonly typed?: Readonly<Record<string, string>>;
  readonly secret?: string;
  readonly name?: string;
}

export interface HubSettingsState {
  readonly page: HubSettingsPage | null;
  readonly pages: ReadonlyArray<HubSettingsMenuPage>;
  readonly error: string | null;
  /** The press being answered, as `pressKey` names it. */
  readonly pending: string | null;
}

export const EMPTY_SETTINGS: HubSettingsState = {
  page: null,
  pages: [],
  error: null,
  pending: null,
};

export const pressKey = ({ action, value }: Pick<HubPress, "action" | "value">): string =>
  `${action}\u001f${value}`;

const withTyped = (drafts: HubDrafts, typed: HubPress["typed"]): HubDrafts => ({
  ...drafts,
  ...Object.fromEntries(Object.entries(typed ?? {}).map(([name, text]) => [`@f.${name}`, text])),
});

const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

export class HubSettingsSession {
  readonly #hub: HubConnection;
  readonly #page: string;
  readonly #isVisible: () => boolean;
  readonly #listeners = new Set<() => void>();
  #state: HubSettingsState = EMPTY_SETTINGS;
  #latest: HubSettingsAnswer | null = null;
  #drafts: HubDrafts = {};
  #acting = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(hub: HubConnection, page: string, isVisible: () => boolean) {
    this.#hub = hub;
    this.#page = page;
    this.#isVisible = isVisible;
  }

  readonly state = (): HubSettingsState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) void this.#refresh();
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) clearTimeout(this.#timer);
    };
  };

  #set(change: Partial<HubSettingsState>) {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }

  #take(next: HubSettingsAnswer) {
    this.#drafts = next.drafts;
    if (JSON.stringify(next) === JSON.stringify(this.#latest)) return;
    this.#latest = next;
    this.#set({ page: next.page, pages: next.pages });
  }

  async #refresh() {
    clearTimeout(this.#timer);
    if (this.#acting === 0 && this.#isVisible()) {
      try {
        const next = await this.#hub.call<HubSettingsAnswer>("settings.view", {
          page: this.#page,
          drafts: this.#drafts,
        });
        // A press answered meanwhile knows more than this does.
        if (this.#acting === 0) this.#take(next);
      } catch (cause) {
        if (this.#latest === null) this.#set({ error: reasonOf(cause) });
      }
    }
    clearTimeout(this.#timer);
    if (this.#listeners.size > 0) this.#timer = setTimeout(() => void this.#refresh(), REFRESH_MS);
  }

  /** Whether the hub took it; what it refused is in `error`, in its words. */
  readonly press = async (asked: HubPress): Promise<boolean> => {
    const { action, value, typed, secret, name } = asked;
    this.#acting += 1;
    this.#set({ pending: pressKey(asked), error: null });
    let error: string | null = null;
    try {
      const next = await this.#hub.call<HubSettingsAnswer>("settings.act", {
        page: this.#page,
        action,
        value,
        drafts: withTyped(this.#drafts, typed),
        ...(secret === undefined ? {} : { secret, name: name ?? "" }),
      });
      this.#take(next);
      error = next.error ?? null;
    } catch (cause) {
      error = reasonOf(cause);
    }
    this.#acting -= 1;
    this.#set({ pending: null, error });
    return error === null;
  };
}
