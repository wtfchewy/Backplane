/**
 * Setup, as the hub runs it (native/host/src/present/onboard.rs). The hub keeps the steps and
 * decides what each press does; this holds the step on screen and what is typed in it.
 */
import { create } from "zustand";

import { liveHub, watchLiveHub } from "@t3tools/backplane/connection";
import type { HubConnection } from "@t3tools/backplane/hub";
import type { AccountsPage, AccountView } from "@t3tools/backplane/accounts";
import {
  openableUrl,
  type HubDrafts,
  type HubRow,
  type HubSettingsAnswer,
} from "@t3tools/backplane/settingsRows";

export interface TourStep {
  readonly id: string;
  readonly title: string;
  readonly group?: string;
  readonly state?: string;
}

export interface TourCard {
  readonly id: string;
  readonly icon?: string;
  readonly title: string;
  readonly desc: string;
  readonly cta: string;
  readonly action: string;
  readonly value: string;
  readonly chosen?: boolean;
}

export interface TourSignIn {
  readonly mode: string;
  readonly org?: string;
  readonly server_url?: string;
  readonly show_server?: boolean;
  readonly show_token?: boolean;
  readonly open_url?: string;
  readonly error_title?: string;
  readonly error_detail?: string;
  readonly who?: string;
  readonly seat_line?: string;
  readonly link_note?: string;
}

export interface Tour {
  readonly id: string;
  readonly counter: string;
  readonly title: string;
  readonly body: string;
  readonly refresh_action?: string;
  readonly next: string;
  readonly back: string;
  readonly skip: string;
  readonly first: boolean;
  readonly quiet_next?: boolean;
  readonly open_url?: string;
  readonly rows?: ReadonlyArray<HubRow>;
  readonly choice_cards?: ReadonlyArray<TourCard>;
  readonly enterprise_form?: TourSignIn | null;
  readonly org_configured?: {
    readonly email?: string;
    readonly pricing_line?: string;
  } | null;
  readonly steps: ReadonlyArray<TourStep>;
}

interface TourAnswer {
  readonly tour: Tour | null;
  readonly drafts?: HubDrafts;
  readonly ended?: boolean;
}

interface OnboardingState {
  readonly tour: Tour | null;
  readonly error: string | null;
  /** The press being answered, as `action` and `value`. */
  readonly pending: string | null;
  readonly typed: Readonly<Record<string, string>>;
  /** Setup was closed before its end; the sidebar offers to finish it. */
  readonly unfinished: boolean;
  /** The agent whose sign-in is under way on the Agents step, and its account. */
  readonly connecting: { readonly provider: string; readonly profile: string } | null;
  /** Setup just ended with Open workspace, which opens the assistant's chat. */
  readonly opensAssistant: boolean;
}

export const useOnboarding = create<OnboardingState>(() => ({
  tour: null,
  error: null,
  pending: null,
  typed: {},
  unfinished: false,
  connecting: null,
  opensAssistant: false,
}));

const { getState, setState } = useOnboarding;

let drafts: HubDrafts = {};
let acting = 0;
/** A sign-in page opens by itself once, when the hub has its address. */
let opensSignIn = false;

const withTyped = (): HubDrafts => ({
  ...drafts,
  ...Object.fromEntries(
    Object.entries(getState().typed).map(([name, text]) => [`@f.${name}`, text]),
  ),
});

function take(answer: TourAnswer): void {
  if (answer.drafts) drafts = answer.drafts;
  const tour = answer.ended ? null : answer.tour;
  if (!tour) {
    opensSignIn = false;
    setState({
      tour: null,
      typed: {},
      connecting: null,
      unfinished: drafts["@ob.closed"] === "1",
    });
    return;
  }
  if (tour.id !== "cloud") opensSignIn = false;
  const signIn = opensSignIn && tour.open_url ? openableUrl(tour.open_url) : null;
  if (signIn) {
    opensSignIn = false;
    window.open(signIn, "_blank", "noopener,noreferrer");
  }
  const { tour: shown, typed } = getState();
  setState({
    // An unchanged step keeps its identity, so the poll draws nothing.
    tour: JSON.stringify(shown) === JSON.stringify(tour) ? shown : tour,
    // What was typed belongs to the step it was typed in.
    typed: shown && shown.id !== tour.id ? {} : typed,
    unfinished: false,
    ...(tour.id === "agents" ? {} : { connecting: null }),
  });
}

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** Asks for the step to show. The hub answers none once setup is done. */
export async function refreshOnboarding(): Promise<void> {
  const hub = liveHub();
  if (!hub || acting > 0) return;
  try {
    const answer = await hub.call<TourAnswer>("onboard.view", { web: true, drafts: withTyped() });
    // A press answered meanwhile knows more than this does.
    if (acting === 0) take(answer);
  } catch {
    // Setup is offered, never required: a hub that cannot show it leaves the app usable.
  }
}

/** What setup answers itself. A step also shows rows of Settings' own, such as the pairing code. */
const isSetupPress = (action: string) =>
  /^(ob-|alwayson-|machine-signin|machine-home)/.test(action);

async function send(hub: HubConnection, action: string, value: string): Promise<TourAnswer> {
  if (isSetupPress(action)) {
    return hub.call<TourAnswer>("onboard.act", { web: true, action, value, drafts: withTyped() });
  }
  const answer = await hub.call<HubSettingsAnswer>("settings.act", {
    page: "machines",
    action,
    value,
    drafts: withTyped(),
  });
  if (answer.error) throw new Error(answer.error);
  drafts = answer.drafts;
  return hub.call<TourAnswer>("onboard.view", { web: true, drafts });
}

/** Starts a sign-in, on the account an earlier press made if there is one, and says whose it is. */
async function signIn(hub: HubConnection, provider: string): Promise<string> {
  const { providers } = await hub.call<AccountsPage>("accounts.page");
  const waiting = providers
    .find((group) => group.provider === provider)
    ?.accounts.find((account) => account.state !== "connected");
  // One already under way keeps its link.
  if (waiting?.state === "connecting") return waiting.id;
  const { account } = await hub.call<{ readonly account?: AccountView }>(
    "account.act",
    waiting ? { profile: waiting.id, provider, action: "signin" } : { provider, action: "add" },
  );
  if (!account) throw new Error("The hub could not start the sign-in.");
  return account.id;
}

export async function pressOnboarding(action: string, value = ""): Promise<boolean> {
  const hub = liveHub();
  if (!hub) return false;
  if (action === "ob-cloud-signin") opensSignIn = true;
  if (action === "ob-cloud-cancel" || action === "ob-cloud-local") opensSignIn = false;
  acting += 1;
  setState({ pending: `${action}\u001f${value}`, error: null });
  try {
    take(await send(hub, action, value));
    if (action === "ob-connect") {
      setState({ connecting: { provider: value, profile: await signIn(hub, value) } });
    }
    if (action === "ob-uber-open") setState({ opensAssistant: true });
    return true;
  } catch (cause) {
    opensSignIn = false;
    setState({ error: messageOf(cause) });
    return false;
  } finally {
    acting -= 1;
    setState({ pending: null });
  }
}

export function typeOnboarding(name: string, text: string): void {
  setState({ typed: { ...getState().typed, [name]: text } });
}

/** Leaves setup where it is, for a page it points to. Settings can resume it. */
export function leaveOnboarding(): void {
  drafts = { "@ob.closed": "1" };
  setState({ tour: null, typed: {}, error: null, connecting: null, unfinished: true });
}

/** The hub's connection, now or as soon as a page that just loaded has one. */
const connected = () =>
  new Promise<void>((resolve) => {
    if (liveHub()) return resolve();
    const stop = watchLiveHub(() => {
      if (!liveHub()) return;
      stop();
      resolve();
    });
  });

/** Opens setup: from the start, where it was left, or at one step. */
export async function openOnboarding(press: {
  readonly action: string;
  readonly value: string;
}): Promise<boolean> {
  await connected();
  return pressOnboarding(press.action, press.value);
}
