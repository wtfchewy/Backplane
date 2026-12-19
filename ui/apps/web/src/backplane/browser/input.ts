/** What the person does to the page, in the hub's words (docs/PHONE-DATA.md, `browser`). */

export interface BrowserTab {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly active: boolean;
}

export interface BrowserTabs {
  readonly url: string;
  readonly tabs: ReadonlyArray<BrowserTab>;
}

export const NO_TABS: BrowserTabs = { url: "", tabs: [] };

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The hub sends a page's tabs as JSON text, empty while it has none. */
export function tabsOf(raw: string): BrowserTabs {
  if (raw === "") return NO_TABS;
  let parsed: { readonly url?: unknown; readonly tabs?: unknown };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    return NO_TABS;
  }
  const tabs = (Array.isArray(parsed.tabs) ? parsed.tabs : []).map((tab: Partial<BrowserTab>) => ({
    id: text(tab.id),
    title: text(tab.title),
    url: text(tab.url),
    active: tab.active === true,
  }));
  return { url: text(parsed.url) || (tabs.find((tab) => tab.active)?.url ?? ""), tabs };
}

const LOCAL_HOST = /^(localhost|[^/:]+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/iu;
const HOST_AND_PORT = /^[^\s/:]+:\d+(\/|$)/u;
const BARE_HOST = /^[^\s/:]+\.[^\s/:.]+(\/|\?|#|$)/u;

/** Where the address bar goes: an address as a browser completes it, and anything else a search. */
export function addressOf(typed: string): string {
  const input = typed.trim();
  if (input === "") return "";
  if (/^https?:\/\//iu.test(input) || input.toLowerCase() === "about:blank") return input;
  if (!/\s/u.test(input)) {
    if (LOCAL_HOST.test(input) || HOST_AND_PORT.test(input)) return `http://${input}`;
    if (BARE_HOST.test(input)) return `https://${input}`;
  }
  return `https://www.google.com/search?${new URLSearchParams({ q: input })}`;
}

export interface PictureBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** The picture's own size in pixels. */
  readonly pictureWidth: number;
  readonly pictureHeight: number;
}

/**
 * A pointer's place on the page, in thousandths of it, or null beside the picture. The picture is
 * fitted inside its box, centred at the top.
 */
export function pagePointOf(
  clientX: number,
  clientY: number,
  box: PictureBox,
): { readonly x: number; readonly y: number } | null {
  if (box.pictureWidth <= 0 || box.pictureHeight <= 0) return null;
  const scale = Math.min(box.width / box.pictureWidth, box.height / box.pictureHeight);
  if (scale <= 0) return null;
  const width = box.pictureWidth * scale;
  const x = (clientX - box.left - (box.width - width) / 2) / width;
  const y = (clientY - box.top) / (box.pictureHeight * scale);
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x: Math.round(x * 1000), y: Math.round(y * 1000) };
}

const PAGE_KEYS: ReadonlySet<string> = new Set([
  "Enter",
  "Backspace",
  "Tab",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Delete",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

const PAGE_CHORDS: Readonly<Record<string, string>> = {
  a: "ControlOrMeta+a",
  y: "ControlOrMeta+y",
  z: "ControlOrMeta+z",
};

/** The key to press on the page. Characters are not here: they come as text, after composition. */
export function pageKeyOf(event: {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}): string | null {
  if (event.altKey) return null;
  if (event.ctrlKey || event.metaKey) {
    const chord = PAGE_CHORDS[event.key.toLowerCase()];
    if (chord === undefined) return null;
    return event.shiftKey ? `Shift+${chord}` : chord;
  }
  return PAGE_KEYS.has(event.key) ? event.key : null;
}
