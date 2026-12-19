import { searchLinesOf, type HubSettingsMenuPage } from "@t3tools/backplane/settingsRows";
import type { EnvironmentId } from "@t3tools/contracts";

import type { AppSymbolName } from "../../../components/ui/AppSymbol";

const ICONS: Readonly<Record<string, AppSymbolName>> = {
  general: "gearshape",
  accounts: "person.crop.circle",
  enterprise: "building.2",
  notifications: "bell.badge",
  agents: "sparkles",
  voice: "mic",
  machines: "desktopcomputer",
  editors: "cpu",
  about: "info.circle",
};

/** The hub's older names for a page, in links and in its own rows, open the page they became. */
const RENAMED: Readonly<Record<string, string>> = {
  appearance: "general",
  threads: "general",
  git: "general",
  keys: "accounts",
  usage: "accounts",
  ordering: "accounts",
  limits: "accounts",
  providers: "accounts",
  hubs: "enterprise",
  timezone: "notifications",
  writing: "agents",
  mcp: "agents",
  skills: "agents",
  rules: "agents",
  permissions: "agents",
  ring: "voice",
  devices: "machines",
  web: "machines",
  home: "machines",
  cad: "editors",
  hardware: "editors",
  setup: "about",
  privacy: "about",
  network: "about",
  import: "about",
  developer: "about",
};

export const hubPageId = (id: string): string => RENAMED[id] ?? id;

/** A settings page named apart from the same page of another hub. */
export const hubPageKey = (environmentId: EnvironmentId, page: string): string =>
  `SettingsHubPage:${environmentId}:${page}`;

export interface HubPageRow {
  readonly id: string;
  readonly icon: AppSymbolName;
  readonly label: string;
  readonly page: string;
  /** Each setting on the page and what else it is found by. */
  readonly terms: ReadonlyArray<string>;
}

export const hubPageRows = (
  environmentId: EnvironmentId,
  pages: ReadonlyArray<HubSettingsMenuPage>,
): ReadonlyArray<HubPageRow> =>
  pages.map((page) => ({
    id: hubPageKey(environmentId, page.id),
    icon: ICONS[page.id] ?? "gearshape",
    label: page.title,
    page: page.id,
    terms: [page.aka, ...searchLinesOf(page).flatMap((line) => [line.label, line.terms])].filter(
      Boolean,
    ),
  }));
