/**
 * The hub's settings rows (native/host/src/present/settings.rs) and what they ask of a page.
 * The hub decides what is on a page and what every press does; this says how a row is drawn.
 */
import { PROVIDER_NAMES } from "./map.ts";

export interface HubButton {
  readonly label: string;
  readonly action: string;
  readonly value: string;
  readonly on?: boolean;
  readonly disabled?: boolean;
}

/** Opens a folder beside the desktop app, which a page cannot; the row's words say where it is. */
const pressable = (buttons: ReadonlyArray<HubButton>): ReadonlyArray<HubButton> =>
  buttons.filter(({ action }) => action !== "open-licenses");

export interface HubField {
  readonly name: string;
  readonly hint?: string;
  readonly secret?: boolean;
  /** Its value goes straight to the hub's vault with Save, never into the drafts. */
  readonly vault?: boolean;
  readonly value?: string;
  /** The characters a short box holds. */
  readonly w?: number;
}

export type HubTone = "" | "ok" | "warn" | "bad" | "busy" | "dim";

export interface FleetItem {
  readonly id?: string;
  readonly title?: string;
  readonly name?: string;
  readonly state?: string;
  readonly note?: string;
  readonly line?: string;
  readonly retryable?: boolean;
}

export interface FleetMachine {
  readonly id: string;
  readonly name?: string;
  readonly online?: boolean;
  readonly isLocal?: boolean;
  readonly os?: string;
  readonly state?: string;
  readonly app?: FleetItem;
  readonly providers?: ReadonlyArray<FleetItem>;
}

export interface HubRow {
  readonly label?: string;
  readonly note?: string;
  readonly buttons?: ReadonlyArray<HubButton>;
  readonly fields?: ReadonlyArray<HubField>;
  readonly select?: {
    readonly id: string;
    readonly action: string;
    readonly current: string;
    readonly currentLabel?: string;
    readonly placeholder?: string;
    readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  };
  readonly tone?: HubTone;
  readonly kind?: string;
  readonly adv?: boolean;
  readonly intro?: boolean;
  readonly head?: boolean;
  /** `true`: the body of the row above it. On a card: the line under its title. */
  readonly sub?: boolean | string;
  readonly in?: boolean;
  readonly changed?: boolean;
  readonly reset?: { readonly action: string; readonly value: string };
  readonly copy?: string;
  readonly progress?: number;
  readonly sublink?: HubButton;
  readonly qr?: ReadonlyArray<string>;
  readonly qrnote?: string;
  readonly step?: string;
  readonly phase?: string;
  readonly provider?: string;
  readonly vmId?: string;
  readonly deviceCode?: string;
  readonly readiness?: {
    readonly checks?: ReadonlyArray<{
      readonly label: string;
      readonly done?: boolean | null;
      readonly buttons?: ReadonlyArray<HubButton>;
    }>;
    readonly moves?: ReadonlyArray<string>;
    readonly stays?: ReadonlyArray<string>;
  };
  // Cards: a skill, a tool server.
  readonly id?: string;
  readonly title?: string;
  readonly meta?: string;
  readonly badge?: string;
  readonly text?: string;
  readonly open?: boolean;
  readonly primary?: number;
  readonly icon?: string | { readonly text: string; readonly bg: string };
  readonly pill?: { readonly text: string; readonly tone?: HubTone };
  readonly toggle?: { readonly on: boolean; readonly action: string; readonly value: string };
  readonly press?: { readonly action: string; readonly value: string };
  readonly fleet?: {
    readonly running?: boolean;
    readonly summary?: Readonly<Record<string, number>>;
    readonly machines?: ReadonlyArray<FleetMachine>;
  };
  readonly costCard?: {
    readonly plan_name?: string;
    readonly hourly_cents?: number;
    readonly monthly_estimate_cents?: number;
    readonly currency?: string;
    readonly args?: ReadonlyArray<{ readonly k: string; readonly v: string | number }>;
  };
}

export interface HubSettingsPage {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly rows: ReadonlyArray<HubRow>;
}

export interface HubSettingsMenuPage {
  readonly id: string;
  readonly title: string;
  readonly group: string;
  /** One line per setting on the page: its label, its note, and other words it is found by. */
  readonly words: string;
  readonly notes: string;
  readonly also: string;
  readonly aka: string;
}

export type HubDrafts = Readonly<Record<string, unknown>>;

export interface HubSettingsAnswer {
  readonly pages: ReadonlyArray<HubSettingsMenuPage>;
  readonly page: HubSettingsPage | null;
  readonly drafts: HubDrafts;
  readonly error?: string;
}

/**
 * Settings of the desktop client this UI replaces. Appearance and the sidebar are this app's own
 * and have their own pages, so the hub's rows for them would change nothing here.
 */
const OTHER_CLIENT_SETTINGS = [
  "ui.theme=",
  "sidebar.view=",
  "sidebar.attention=",
  "sidebar.groups=",
  "tray.enabled=",
  "viewer.mech=",
  "viewer.designMode=",
];

/** The same settings as the hub's search words name them. */
const OTHER_CLIENT_LABELS: Readonly<Record<string, ReadonlyArray<string>>> = {
  general: [
    "Hub default theme",
    "Thread list",
    "Only threads that need attention",
    "Group projects",
    "Show tray icon",
  ],
  editors: ["Mech tab", "Open designs in"],
};

const belongsToAnotherClient = (row: HubRow) =>
  (row.buttons ?? []).some(
    (button) =>
      button.action === "setting" &&
      OTHER_CLIENT_SETTINGS.some((prefix) => button.value.startsWith(prefix)),
  );

/**
 * The hub offers its own KiCad in the words of the desktop client, which shows that KiCad inside
 * its window. This app opens it in a window of its own, so it does not promise otherwise.
 */
const KICAD_OFFER: ReadonlyArray<readonly [string, string]> = [
  ["goes beside it and opens inside Backplane.", "goes beside it and lets agents edit."],
  ["adds editing by agents and opens inside Backplane.", "adds editing by agents."],
];

export const inThisApp = (row: HubRow): HubRow =>
  row.note
    ? { ...row, note: KICAD_OFFER.reduce((note, [from, to]) => note.replace(from, to), row.note) }
    : row;

const isBare = (row: HubRow) =>
  !row.note &&
  !row.kind &&
  !row.step &&
  !row.select &&
  !row.copy &&
  (row.buttons ?? []).length === 0 &&
  (row.fields ?? []).length === 0 &&
  (row.qr ?? []).length === 0 &&
  row.progress === undefined;

/** A label with nothing under it that says a list is empty is a line of the page, not a title. */
const isHeading = (row: HubRow) =>
  row.kind === "head" || row.intro === true || (isBare(row) && !/^no /i.test(row.label ?? ""));

export interface HubSection {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly actions: ReadonlyArray<HubButton>;
  readonly rows: ReadonlyArray<HubRow>;
}

export interface HubPageLayout {
  readonly sections: ReadonlyArray<HubSection>;
  readonly advanced: ReadonlyArray<HubSection>;
}

function sectionsOf(rows: ReadonlyArray<HubRow>, untitled: string): ReadonlyArray<HubSection> {
  const sections: Array<{
    title: string;
    description: string;
    actions: ReadonlyArray<HubButton>;
    rows: Array<HubRow>;
  }> = [{ title: untitled, description: "", actions: [], rows: [] }];
  for (const row of rows) {
    if (isHeading(row)) {
      sections.push({
        title: row.label ?? "",
        description: row.note ?? "",
        actions: pressable(row.buttons ?? []),
        rows: [],
      });
      if (row.fields?.length || row.select) sections.at(-1)!.rows.push({ ...row, note: "" });
    } else sections.at(-1)!.rows.push(row);
  }
  return sections
    .filter((section) => section.rows.length > 0 || section.actions.length > 0)
    .map((section, index) => ({ ...section, key: `${index}:${section.title}` }));
}

/** A page's rows as titled groups, with the rarely needed ones apart. */
export function layoutOf(page: HubSettingsPage): HubPageLayout {
  const rows = page.rows.filter((row) => !belongsToAnotherClient(row)).map(inThisApp);
  return {
    sections: sectionsOf(
      rows.filter((row) => !row.adv),
      page.title,
    ),
    advanced: sectionsOf(
      rows.filter((row) => row.adv === true),
      page.title,
    ),
  };
}

export type HubControls =
  | {
      readonly kind: "switch";
      readonly on: boolean;
      /** What pressing the switch sends. */
      readonly press: HubButton;
      readonly extra: ReadonlyArray<HubButton>;
    }
  | {
      readonly kind: "choice";
      readonly current: HubButton;
      readonly choices: ReadonlyArray<HubButton>;
      readonly extra: ReadonlyArray<HubButton>;
    }
  | { readonly kind: "buttons"; readonly extra: ReadonlyArray<HubButton> };

/** What one button of a set changes, or "" when a button does something instead of choosing. */
function choiceOf(button: HubButton): string {
  if (button.action === "setting") {
    // A chain's buttons move its members; they are not values to choose between.
    const key = button.value.slice(0, button.value.indexOf("="));
    return key === "fallback.chain" ? "" : `setting:${key}`;
  }
  if (button.value === "save" || button.value === "") return "";
  return /^(plan-guardrail|task-budget|quota-stop-.*|skill-allow|mcp-allow|notify-quiet|alwayson-other-stayson)$/.test(
    button.action,
  )
    ? button.action
    : "";
}

const isOn = (button: HubButton | undefined) => button?.label.toLowerCase() === "on";
const isOff = (button: HubButton | undefined) => button?.label.toLowerCase() === "off";

/** How a row's buttons are drawn: a switch, one choice of several, or buttons. */
export function controlsOf(buttons: ReadonlyArray<HubButton>): HubControls {
  const [first, second] = buttons;
  if (first && second && ((isOn(first) && isOff(second)) || (isOff(first) && isOn(second)))) {
    const on = isOn(first) ? first : second;
    const off = on === first ? second : first;
    return {
      kind: "switch",
      on: on.on === true,
      press: on.on === true ? off : on,
      extra: buttons.slice(2),
    };
  }
  const key = buttons.map(choiceOf).find((value) => value !== "");
  const choices = key ? buttons.filter((button) => choiceOf(button) === key) : [];
  const lit = choices.filter((button) => button.on === true);
  if (choices.length > 1 && lit.length === 1) {
    return {
      kind: "choice",
      current: lit[0]!,
      choices,
      extra: buttons.filter((button) => !choices.includes(button)),
    };
  }
  return { kind: "buttons", extra: buttons };
}

/** A card's buttons, without the ones its switch or the card itself already are. */
export const cardButtons = (row: HubRow) =>
  (row.buttons ?? []).filter(
    (button) => button.action !== row.toggle?.action && button.action !== row.press?.action,
  );

const slug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

/** Where a search lands: a row's element, by its page and its words. */
export const hubRowId = (page: string, label: string) => `hub-${page}-${slug(label)}`;

/** The settings a page holds, for the search. */
export function searchLinesOf(page: HubSettingsMenuPage) {
  const notes = page.notes.split("\n");
  const also = page.also.split("\n");
  return page.words
    .split("\n")
    .map((label, index) => ({ label, terms: `${notes[index] ?? ""} ${also[index] ?? ""}` }))
    .filter(
      (line) => line.label !== "" && !(OTHER_CLIENT_LABELS[page.id] ?? []).includes(line.label),
    );
}

/** Programs whose names are written small. */
const SMALL_NAMES = new Set(["tscircuit", "kicad-cli"]);

/** A choice as a person reads it: the hub names some by the bare value it saves. */
export function choiceLabel({ label }: HubButton): string {
  const provider = PROVIDER_NAMES[label];
  if (provider !== undefined) return provider;
  return SMALL_NAMES.has(label) ? label : label.charAt(0).toUpperCase() + label.slice(1);
}

/** Only web pages open from a row; a hub answer can never make the page open anything else. */
export function openableUrl(url: string): string | null {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}
