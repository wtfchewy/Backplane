/**
 * Restarting a hub from here (docs/PHONE-DATA.md, "The Hub screen"): plain HTTP to its paired
 * addresses, so that it works with the socket down or only the hub's guard answering. What each
 * answer shows is decided here; the hub's own words pass through as they are.
 */
import { hubMount } from "@t3tools/shared/hubAddress";
import { msg, type Msg } from "gt-react-native";

/** The hub's own words as they came, or ours in the person's language. */
export type Words = string | Msg;

export interface HubAction {
  readonly id: string;
  readonly label: Words;
  readonly text: string;
}

export interface HubIncident {
  readonly at: number;
  readonly what: string;
  readonly why: string;
  readonly did: string;
}

export interface HubNoticeText {
  readonly text: string;
  readonly tone: string;
}

export interface HubPanel {
  readonly text: Words;
  readonly actions: ReadonlyArray<HubAction>;
  readonly incidents: ReadonlyArray<HubIncident>;
  readonly notice?: HubNoticeText;
}

/** `code` is 0 when nothing answered, and `body` undefined when the answer was not JSON. */
export interface HubAnswer {
  readonly code: number;
  readonly body: unknown;
}

export interface HubWait {
  readonly text: Words;
  readonly done: boolean;
  /** The restart has shown itself: no answer, starting or hung. */
  readonly moved: boolean;
}

const NO_ANSWER: HubAnswer = { code: 0, body: undefined };
const POLL_MS = 2_000;
const LIMIT_MS = 180_000;
/** The old hub answers for a moment after it agreed, so its word counts only after this. */
const SETTLE_MS = 10_000;
const HEALTH_TIMEOUT_MS = 5_000;
const CALL_TIMEOUT_MS = 12_000;

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;
const textOf = (fields: Fields | null, name: string): string => {
  const value = fields?.[name];
  return typeof value === "string" ? value : "";
};
const listOf = (value: unknown): ReadonlyArray<Fields> =>
  Array.isArray(value) ? value.map(fieldsOf).filter((item) => item !== null) : [];

const restart = (): HubAction => ({ id: "restart", label: msg("Restart hub"), text: "" });
const pairAgain = () => msg("The hub refused this device's pairing. Pair it again.");

/** What `/hub/status` says. */
export function panelOf({ code, body }: HubAnswer): HubPanel {
  const fields = fieldsOf(body);
  if (code === 401) {
    return { text: textOf(fields, "text") || pairAgain(), actions: [], incidents: [] };
  }
  if (code < 200 || code > 299 || fields === null || !("guard" in fields)) {
    return {
      text: msg("The hub's status cannot be fetched."),
      actions: [restart()],
      incidents: [],
    };
  }
  const guard = fieldsOf(fields.guard);
  const notice = fieldsOf(fields.notice);
  return {
    text: guard
      ? textOf(guard, "text") || textOf(guard, "state")
      : msg("Restart is not available from here."),
    actions: guard
      ? listOf(guard.actions).map((action) => ({
          id: textOf(action, "id"),
          label: textOf(action, "label") || textOf(action, "id"),
          text: textOf(action, "text"),
        }))
      : [restart()],
    // The hub lists the oldest first and counts in seconds.
    incidents: listOf(fields.incidents)
      .map((incident) => ({
        at: Number(incident.at ?? 0) * 1000,
        what: textOf(incident, "what"),
        why: textOf(incident, "why"),
        did: textOf(incident, "did"),
      }))
      .toReversed(),
    ...(notice ? { notice: { text: textOf(notice, "text"), tone: textOf(notice, "tone") } } : {}),
  };
}

/** What `/hub/control` says, and whether to wait for the hub now. */
export function replyOf({ code, body }: HubAnswer): {
  readonly text: Words;
  readonly wait: boolean;
} {
  const fields = fieldsOf(body);
  const text = textOf(fields, "text");
  const said = (other: Words, wait = false) => ({ text: text || other, wait });
  if (code >= 200 && code <= 299) {
    return fields?.ok === false
      ? said(msg("The hub refused."))
      : said(msg({ context: "the request went to the hub" })`Sent.`, true);
  }
  if (code === 401) return said(pairAgain());
  if (code === 409) return said(msg("The hub refused."));
  if (code === 404) return said(msg("This hub cannot do that yet (update it)."));
  return said(msg("The machine cannot be reached."));
}

const SETTLED = new Set(["ok", "degraded", "down"]);

function resultOf(status: string, safe: boolean): Words {
  if (status === "down") return msg("Hub is down.");
  if (status === "degraded") {
    return safe ? msg("Hub is up in safe mode, degraded.") : msg("Hub is up, degraded.");
  }
  return safe ? msg("Hub is up in safe mode.") : msg("Hub is up.");
}

/** One answer of `/healthz` after the hub agreed. A 503 with a body is an answer too. */
export function waitOf({ body }: HubAnswer, elapsedMs: number, movedBefore: boolean): HubWait {
  const fields = fieldsOf(body);
  const status = textOf(fields, "status");
  const settled = SETTLED.has(status);
  const moved = movedBefore || !settled;
  if (settled && (moved || elapsedMs >= SETTLE_MS)) {
    return { text: resultOf(status, fields?.safe === true), done: true, moved };
  }
  const silent = settled || status === "";
  if (elapsedMs >= LIMIT_MS) {
    return {
      text: silent
        ? msg("No answer from the hub after 3 minutes.")
        : msg`Hub still ${{ status }} after 3 minutes.`,
      done: true,
      moved,
    };
  }
  return {
    text: silent ? msg("Waiting for the hub…") : msg`Hub is ${{ status }}…`,
    done: false,
    moved,
  };
}

/** One way to a paired hub. */
export interface HubRoute {
  /** Without a slash at the end. */
  readonly address: string;
  readonly token: string;
}

export interface HubHttp {
  readonly status: () => Promise<HubAnswer>;
  readonly control: (action: string) => Promise<HubAnswer>;
  readonly health: () => Promise<HubAnswer>;
}

type Fetch = (
  url: string,
  init: {
    readonly method: string;
    readonly headers: Record<string, string>;
    readonly body?: string;
    readonly signal: AbortSignal;
    readonly redirect: "error";
    readonly credentials: "omit";
  },
) => Promise<{ readonly status: number; readonly json: () => Promise<unknown> }>;

/**
 * A saved address can belong to another machine on another network, so the credential goes only
 * where no other hub answers, and never along a redirect.
 */
export function hubHttp(
  hubId: string,
  readRoutes: () => Promise<ReadonlyArray<HubRoute>>,
  fetch: Fetch,
): HubHttp {
  let reached: HubRoute | undefined;

  const ask = async (
    route: HubRoute,
    path: string,
    options: { readonly credential?: boolean; readonly action?: string; readonly ms: number },
  ): Promise<HubAnswer> => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), options.ms);
    // An Enterprise server lets nothing through to its Cloud Hubs without one.
    const credential = options.credential || hubMount(new URL(route.address).pathname) !== "";
    try {
      const response = await fetch(`${route.address}${path}`, {
        method: options.action === undefined ? "GET" : "POST",
        headers: {
          accept: "application/json",
          ...(credential ? { authorization: `Bearer ${route.token}` } : {}),
          ...(options.action === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(options.action === undefined
          ? {}
          : { body: JSON.stringify({ action: options.action }) }),
        signal: stop.signal,
        redirect: "error",
        credentials: "omit",
      });
      return {
        code: response.status,
        body: await response.json().catch(() => undefined),
      };
    } catch {
      return NO_ANSWER;
    } finally {
      clearTimeout(timer);
    }
  };

  const answers = async (route: HubRoute): Promise<boolean> => {
    const [health, hello] = await Promise.all([
      ask(route, "/healthz", { ms: HEALTH_TIMEOUT_MS }),
      ask(route, "/hello", { ms: HEALTH_TIMEOUT_MS }),
    ]);
    // The guard answers for a hub that is down, and does not say which it is.
    const id = textOf(fieldsOf(hello.body), "id");
    return id === "" ? textOf(fieldsOf(health.body), "status") !== "" : id === hubId;
  };

  const reach = async (): Promise<HubRoute | undefined> => {
    const routes = await readRoutes();
    const answered = await Promise.all(routes.map(answers));
    reached = routes.find((_, index) => answered[index]);
    return reached;
  };

  return {
    status: async () => {
      const route = await reach();
      return route
        ? ask(route, "/hub/status", { credential: true, ms: CALL_TIMEOUT_MS })
        : NO_ANSWER;
    },
    control: async (action) => {
      const route = reached ?? (await reach());
      return route
        ? ask(route, "/hub/control", { credential: true, action, ms: CALL_TIMEOUT_MS })
        : NO_ANSWER;
    },
    health: async () => (reached ? ask(reached, "/healthz", { ms: HEALTH_TIMEOUT_MS }) : NO_ANSWER),
  };
}

export interface HubRescueState {
  /** Null while the hub is asked. */
  readonly panel: HubPanel | null;
  readonly busy: boolean;
  /** What the hub answered to the last press. */
  readonly answer: Words;
  readonly progress: Words;
}

/** The screen's state. It asks nothing while nobody watches, and waits while the app is away. */
export class HubRescue {
  readonly #http: HubHttp;
  readonly #isActive: () => boolean;
  readonly #listeners = new Set<() => void>();
  #state: HubRescueState = { panel: null, busy: false, answer: "", progress: "" };
  #asked = 0;
  #since: number | null = null;
  #moved = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(http: HubHttp, isActive: () => boolean) {
    this.#http = http;
    this.#isActive = isActive;
  }

  readonly state = (): HubRescueState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) {
      if (this.#since !== null) this.#wait();
      else if (this.#state.panel === null) void this.load();
    }
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) clearTimeout(this.#timer);
    };
  };

  #set(change: Partial<HubRescueState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }

  readonly load = async (): Promise<void> => {
    const asked = ++this.#asked;
    this.#set({ panel: null });
    const panel = panelOf(await this.#http.status());
    if (asked === this.#asked) this.#set({ panel });
  };

  readonly send = async (action: HubAction): Promise<void> => {
    if (this.#state.busy) return;
    this.#set({ busy: true, answer: "", progress: "" });
    const reply = replyOf(await this.#http.control(action.id));
    this.#set({ answer: reply.text, busy: reply.wait });
    if (!reply.wait) return;
    this.#since = Date.now();
    this.#moved = false;
    if (this.#listeners.size > 0) this.#wait();
  };

  #wait(): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#look(), POLL_MS);
  }

  async #look(): Promise<void> {
    const since = this.#since;
    if (since === null) return;
    if (!this.#isActive()) return this.#wait();
    const step = waitOf(await this.#http.health(), Date.now() - since, this.#moved);
    if (this.#since !== since) return;
    this.#moved = step.moved;
    if (step.done) {
      this.#since = null;
      this.#set({ progress: step.text, busy: false });
      await this.load();
      return;
    }
    this.#set({ progress: step.text });
    if (this.#listeners.size > 0) this.#wait();
  }
}
