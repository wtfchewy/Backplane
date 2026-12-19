/** What this app keeps for itself: the window's place and theme, and the page's own settings. */
import * as FS from "node:fs";
import * as Path from "node:path";

import type { DesktopTheme, QuitConfirmationMode } from "@t3tools/contracts";
import * as Electron from "electron";

import { type Bounds, readBounds } from "./bounds.ts";

export interface WindowState {
  readonly bounds: Bounds | null;
  readonly maximized: boolean;
  readonly theme: DesktopTheme;
}

type Json = Readonly<Record<string, unknown>>;

const file = (name: string) => Path.join(Electron.app.getPath("userData"), name);

function read(name: string): Json {
  try {
    const value: unknown = JSON.parse(FS.readFileSync(file(name), "utf8"));
    return typeof value === "object" && value !== null ? { ...value } : {};
  } catch {
    return {};
  }
}

function write(name: string, value: object): void {
  try {
    FS.mkdirSync(Path.dirname(file(name)), { recursive: true });
    FS.writeFileSync(`${file(name)}.new`, JSON.stringify(value));
    FS.renameSync(`${file(name)}.new`, file(name));
  } catch (error) {
    console.warn(`could not save ${name}:`, error);
  }
}

export const isTheme = (value: unknown): value is DesktopTheme =>
  value === "light" || value === "dark" || value === "system";

export function readWindowState(): WindowState {
  const { bounds, maximized, theme } = read("window.json");
  return {
    bounds: readBounds(bounds),
    maximized: maximized === true,
    theme: isTheme(theme) ? theme : "system",
  };
}

export const writeWindowState = (next: Partial<WindowState>): void =>
  write("window.json", { ...readWindowState(), ...next });

const CLIENT_SETTINGS = "client-settings.json";

/** The page reads these with its own schema; null is a person who has changed nothing. */
export function readClientSettings(): Json | null {
  const settings = read(CLIENT_SETTINGS);
  return Object.keys(settings).length > 0 ? settings : null;
}

export const writeClientSettings = (settings: object): void => write(CLIENT_SETTINGS, settings);

export function quitConfirmation(): QuitConfirmationMode {
  const mode = readClientSettings()?.confirmQuit;
  return mode === "direct" || mode === "double-click" ? mode : "hold";
}

export function savedLanguage(): string {
  const language = readClientSettings()?.language;
  return typeof language === "string" ? language : "system";
}
