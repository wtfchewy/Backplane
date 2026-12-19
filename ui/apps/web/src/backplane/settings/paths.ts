/** Where each of the hub's settings pages lives in this app. */
import type { SettingsPath } from "~/components/settings/settingsSearch";

export const HUB_SETTINGS_PATHS = {
  general: "/settings/general",
  accounts: "/settings/accounts",
  enterprise: "/settings/enterprise",
  notifications: "/settings/notifications",
  agents: "/settings/agents",
  voice: "/settings/voice",
  machines: "/settings/machines",
  editors: "/settings/editors",
  about: "/settings/about",
} as const satisfies Readonly<Record<string, SettingsPath>>;

export type HubSettingsPageId = keyof typeof HUB_SETTINGS_PATHS;

/** The hub's older names for a page open the page they became. */
const RENAMED: Readonly<Record<string, HubSettingsPageId>> = {
  ...Object.fromEntries(
    (
      [
        ["general", ["appearance", "threads", "mouse", "git", "browser"]],
        ["accounts", ["keys", "usage", "ordering", "limits", "providers"]],
        ["enterprise", ["hubs"]],
        ["notifications", ["timezone"]],
        ["agents", ["writing", "mcp", "skills", "rules", "permissions"]],
        ["voice", ["ring"]],
        ["machines", ["devices", "web", "home"]],
        ["editors", ["cad", "hardware"]],
        ["about", ["setup", "privacy", "network", "import", "developer"]],
      ] as const
    ).flatMap(([page, names]) => names.map((name) => [name, page] as const)),
  ),
};

export const hubSettingsPath = (id: string): SettingsPath =>
  HUB_SETTINGS_PATHS[(RENAMED[id] ?? id) as HubSettingsPageId] ?? HUB_SETTINGS_PATHS.general;
