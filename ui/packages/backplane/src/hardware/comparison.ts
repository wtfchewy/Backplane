/** The version each drawing is compared with, kept while another tab is on show. */
import type { HubConnection } from "../hub.ts";
import type { DesignVersion } from "./viewer.ts";
import type { Drawing } from "../views.ts";

const compared = new Map<string, DesignVersion>();
const listeners = new Set<(thread: string, view: Drawing) => void>();
const keyOf = (thread: string, view: Drawing) => `${view}\n${thread}`;

export const comparedWith = (thread: string, view: Drawing): DesignVersion | null =>
  compared.get(keyOf(thread, view)) ?? null;

/** Null draws the design as it is now. */
export function compareWith(thread: string, view: Drawing, version: DesignVersion | null): void {
  if (comparedWith(thread, view)?.commit === version?.commit) return;
  if (version) compared.set(keyOf(thread, view), version);
  else compared.delete(keyOf(thread, view));
  for (const listener of listeners) listener(thread, view);
}

export function onComparison(listener: (thread: string, view: Drawing) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The versions of a thread's design, the latest turns first. */
export async function designVersions(
  hub: HubConnection,
  thread: string,
): Promise<ReadonlyArray<DesignVersion>> {
  const { refs } = await hub.call<{ readonly refs?: ReadonlyArray<DesignVersion> }>("viewer.refs", {
    thread,
  });
  return refs ?? [];
}

/**
 * The design as it was before the thread worked on it: before its first turn, else where its branch
 * began. A hardware project's boards are on its main branch, so a branch tells nothing there.
 */
export const versionBefore = (versions: ReadonlyArray<DesignVersion>): DesignVersion | null =>
  versions.findLast(({ kind }) => kind === "snap") ??
  versions.find(({ kind }) => kind === "base") ??
  null;
