import { resolveLocale } from "@t3tools/client-runtime/locales";
import * as Electron from "electron";
import { initializeGT, setLocale } from "gt-i18n";

/**
 * `m` resolves a `msg()` message in the active UI language at call time. Pass numbers as strings
 * so nothing reformats them (a port of 3800 would print "3,800"). Import it from here, not from
 * gt-i18n: this module sets GT up, so English renders before a language is applied.
 */
export { m, onLocaleChange } from "gt-i18n";

const DEFAULT_LOCALE = "en";

// English is the source text and loads nothing. Keep the keys in step with gt.config.json.
const CATALOGS: Readonly<Record<string, () => Promise<{ readonly default: unknown }>>> = {
  de: () => import("./translations/de.json", { with: { type: "json" } }),
  es: () => import("./translations/es.json", { with: { type: "json" } }),
  fr: () => import("./translations/fr.json", { with: { type: "json" } }),
  ja: () => import("./translations/ja.json", { with: { type: "json" } }),
  ko: () => import("./translations/ko.json", { with: { type: "json" } }),
  pl: () => import("./translations/pl.json", { with: { type: "json" } }),
  "pt-BR": () => import("./translations/pt-BR.json", { with: { type: "json" } }),
  ru: () => import("./translations/ru.json", { with: { type: "json" } }),
  sv: () => import("./translations/sv.json", { with: { type: "json" } }),
  zh: () => import("./translations/zh.json", { with: { type: "json" } }),
};
const SUPPORTED_LOCALES = [DEFAULT_LOCALE, ...Object.keys(CATALOGS)];

// Sets GT up before it returns its promise, which only waits for the starting locale's catalog.
void initializeGT({
  defaultLocale: DEFAULT_LOCALE,
  locales: SUPPORTED_LOCALES,
  loadTranslations: async (locale) => (await CATALOGS[locale]!()).default,
});

/** Activates the saved `language` client setting; "system" follows the OS language order. */
export async function applyLanguage(language: string): Promise<void> {
  // GT keeps the latest of two overlapping switches and only notifies listeners of a change.
  await setLocale(
    resolveLocale(
      language,
      Electron.app.getPreferredSystemLanguages(),
      SUPPORTED_LOCALES,
      DEFAULT_LOCALE,
    ),
  );
}
