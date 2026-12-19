import type { HubConnection } from "./hub.ts";

/** The folder the hub keeps new projects in: where it would clone one. Null when it will not say. */
export const newProjectsRoot = (hub: HubConnection): Promise<string | null> =>
  hub
    .call<{ readonly defaultParent?: string }>("clone.dest", { repo: "new/project" })
    .then(({ defaultParent }) => defaultParent?.replace(/\/+$/u, "") || null)
    .catch(() => null);

/** A project's folder, named after it; what a path cannot hold becomes a hyphen. */
export const folderNameOf = (name: string): string =>
  name
    .trim()
    .replace(/[/\\:*?"<>|\p{Cc}]+/gu, "-")
    .replace(/^[.\s-]+|[.\s-]+$/gu, "") || "project";
