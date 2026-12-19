/** Settings pages a Settings row opens. */
export const SETTINGS_PAGE_TARGETS = [
  "SettingsEnvironments",
  "SettingsNotifications",
  "SettingsAbout",
  "SettingsArchive",
  "SettingsAppearance",
  "SettingsLanguage",
  "SettingsNavigation",
  "SettingsThreadRows",
  "SettingsOrganization",
  "SettingsProjectOverview",
  "SettingsKeyboard",
  "SettingsFollowUp",
  "SettingsProjectGrouping",
  "SettingsClientStorage",
  "SettingsOpenSourceLicenses",
] as const;

export type SettingsPageTarget = (typeof SETTINGS_PAGE_TARGETS)[number];
