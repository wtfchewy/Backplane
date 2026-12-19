import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

type Listed = Pick<
  EnvironmentThreadShell,
  "environmentId" | "projectId" | "archivedAt" | "settledOverride" | "latestUserMessageAt"
>;

const newestFirst = (a: Listed, b: Listed) =>
  String(b.latestUserMessageAt ?? "").localeCompare(String(a.latestUserMessageAt ?? ""));

/** A project's threads for its page, newest first. Archived ones are in the Archive. */
export function projectThreads<T extends Listed>(
  threads: ReadonlyArray<T>,
  environmentId: string,
  projectId: string,
): { readonly open: ReadonlyArray<T>; readonly settled: ReadonlyArray<T> } {
  const own = threads
    .filter(
      (thread) =>
        thread.environmentId === environmentId &&
        thread.projectId === projectId &&
        thread.archivedAt === null,
    )
    .toSorted(newestFirst);
  return {
    open: own.filter((thread) => thread.settledOverride !== "settled"),
    settled: own.filter((thread) => thread.settledOverride === "settled"),
  };
}
