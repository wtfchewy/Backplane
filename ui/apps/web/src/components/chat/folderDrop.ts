import type { EnvironmentId, ProviderRuntimeModeLimit, RuntimeMode } from "@t3tools/contracts";

/** Whether a folder dropped here is one the thread's hub can read: only when it runs on this computer. */
export type FolderDropTarget = "local" | "remote";

export const folderDropTarget = (
  environmentId: EnvironmentId,
  hostEnvironmentId: string | null,
): FolderDropTarget => (environmentId === hostEnvironmentId ? "local" : "remote");

export function resolveLocalFilePath(
  file: File,
  getPathForFile: ((file: File) => string) | undefined,
): string | null {
  const path = getPathForFile?.(file);
  return typeof path === "string" && path.length > 0 ? path : null;
}

export function canFallbackLocalFileToPath(input: {
  readonly runtimeMode: RuntimeMode;
  readonly runtimeModeCeilingDenial: string | undefined;
  readonly runtimeModeLimits: ReadonlyArray<ProviderRuntimeModeLimit>;
  readonly canInsertComposerText: boolean;
  readonly target: FolderDropTarget;
}): boolean {
  return (
    input.target !== "remote" &&
    input.canInsertComposerText &&
    input.runtimeMode === "full-access" &&
    input.runtimeModeCeilingDenial === undefined &&
    !input.runtimeModeLimits.some((limit) => limit.mode === "full-access")
  );
}
