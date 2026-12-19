import type { HubEntry, HubNews } from "./hub.ts";

const FAR = "~";

/** The person's own message or an agent's: not the reply being written, a tool, a question or a note. */
export function canDelete(thread: string, entry: HubEntry | undefined): boolean {
  if (entry === undefined || entry.live || thread.includes(FAR)) return false;
  return entry.kind === "user" || entry.kind === "assistant";
}

/** The pictures a reply names that its text does not already draw. */
export function undrawnImages(
  entry: Pick<HubEntry, "images" | "text"> | undefined,
): ReadonlyArray<string> {
  return (entry?.images ?? []).filter(
    (path) => !entry!.text.includes(`](${path}`) && !entry!.text.includes(`](<${path}`),
  );
}

/** Where a card's buttons go: an address outside Backplane is the browser's, the rest the hub's to resolve. */
export function newsLinks(
  item: HubNews["items"][number],
): ReadonlyArray<{ readonly label: string; readonly url: string; readonly web: boolean }> {
  const own = item.refLabel && item.refUrl ? [{ label: item.refLabel, url: item.refUrl }] : [];
  const listed = (item.links ?? []).filter(({ label, url }) => label !== "" && url !== "");
  return (listed.length > 0 ? listed : own).map(({ label, url }) => ({
    label,
    url: url.trim(),
    web: /^(?:https?:\/\/|mailto:)/iu.test(url.trim()),
  }));
}

/** How many pieces of news in a chat were not marked read. */
export const unreadNews = (entries: ReadonlyArray<Pick<HubEntry, "push">>): number =>
  entries.reduce(
    (count, { push }) => count + (push && push.acked !== true ? push.items.length : 0),
    0,
  );
