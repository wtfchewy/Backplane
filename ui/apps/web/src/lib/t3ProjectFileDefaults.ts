import type { EnvironmentId, T3ProjectFile } from "@t3tools/contracts";

// Backplane keeps a project's settings in the hub, never in a file in the repository, so there
// is nothing to read. New threads still ask here for a repository's own defaults.

export async function readT3ProjectFile(
  _environmentId: EnvironmentId,
  _workspaceRoot: string,
  _signal?: AbortSignal,
): Promise<T3ProjectFile | null> {
  return null;
}

export function peekT3ProjectFile(
  _environmentId: EnvironmentId,
  _workspaceRoot: string,
): T3ProjectFile | null | undefined {
  return null;
}
