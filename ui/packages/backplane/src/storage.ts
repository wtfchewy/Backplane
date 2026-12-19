/** What the hub does not keep for this UI yet: read marks and its own preferences, per device. */
import {
  DEFAULT_SERVER_SETTINGS,
  KeybindingsConfig,
  ServerSettings,
  type KeybindingRule,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { hubStorage } from "./host.ts";

const VISITS_KEY = "backplane:thread-visits";
const TERMINALS_KEY = "backplane:terminals";
const SETTINGS_KEY = "backplane:server-settings";
const KEYBINDINGS_KEY = "backplane:keybindings";
const MAX_VISITS = 1_000;
const DRAWINGS_KEY = "backplane:drawings-shown";
const MAX_TERMINALS = 200;
const MAX_DRAWINGS = 500;

const SettingsJson = Schema.fromJsonString(ServerSettings);
const KeybindingsJson = Schema.fromJsonString(KeybindingsConfig);

function read(key: string): string | null {
  try {
    return hubStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    hubStorage()?.setItem(key, value);
  } catch {
    // Private browsing or a full disk: the value still holds for this page.
  }
}

export function readVisits(): Map<string, number> {
  try {
    return new Map(JSON.parse(read(VISITS_KEY) ?? "[]") as Array<[string, number]>);
  } catch {
    return new Map();
  }
}

export function writeVisit(threadId: string, at: number): void {
  // Read again: another tab may have written since.
  const visits = readVisits();
  visits.delete(threadId);
  visits.set(threadId, at);
  write(VISITS_KEY, JSON.stringify([...visits].slice(-MAX_VISITS)));
}

/** The hub's key of each terminal this browser opened, by its thread and name. */
export function readTerminalKeys(): Map<string, string> {
  try {
    return new Map(JSON.parse(read(TERMINALS_KEY) ?? "[]") as Array<[string, string]>);
  } catch {
    return new Map();
  }
}

export function writeTerminalKeys(keys: ReadonlyMap<string, string>): void {
  write(TERMINALS_KEY, JSON.stringify([...keys].slice(-MAX_TERMINALS)));
}

/** Marks that a thread has opened its first drawing; false when it already had. */
export function markDrawingShown(threadKey: string): boolean {
  let shown: ReadonlyArray<string> = [];
  try {
    shown = JSON.parse(read(DRAWINGS_KEY) ?? "[]") as string[];
  } catch {
    // Unreadable: start over.
  }
  if (shown.includes(threadKey)) return false;
  write(DRAWINGS_KEY, JSON.stringify([...shown, threadKey].slice(-MAX_DRAWINGS)));
  return true;
}

export function readSettings(): ServerSettings {
  const saved = read(SETTINGS_KEY);
  if (saved === null) return DEFAULT_SERVER_SETTINGS;
  try {
    return Schema.decodeSync(SettingsJson)(saved);
  } catch {
    return DEFAULT_SERVER_SETTINGS;
  }
}

export function writeSettings(settings: ServerSettings): void {
  write(SETTINGS_KEY, Schema.encodeSync(SettingsJson)(settings));
}

export function readKeybindings(): ReadonlyArray<KeybindingRule> {
  const saved = read(KEYBINDINGS_KEY);
  if (saved === null) return [];
  try {
    return Schema.decodeSync(KeybindingsJson)(saved);
  } catch {
    return [];
  }
}

export function writeKeybindings(changed: ReadonlyArray<KeybindingRule>): void {
  write(KEYBINDINGS_KEY, Schema.encodeSync(KeybindingsJson)(changed));
}
