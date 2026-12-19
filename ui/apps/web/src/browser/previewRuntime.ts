import type { EnvironmentId, PreviewRuntime } from "@t3tools/contracts";

import {
  readEnvironmentSupportsServerBrowser,
  useEnvironmentSupportsServerBrowser,
} from "~/state/entities";

/** The hub runs the browser and streams it, to a browser and to the desktop app alike. */
export const previewRuntimeFor = (environmentId: EnvironmentId): PreviewRuntime | undefined =>
  readEnvironmentSupportsServerBrowser(environmentId) ? "server" : undefined;

export const isPreviewAvailableFor = (environmentId: EnvironmentId): boolean =>
  readEnvironmentSupportsServerBrowser(environmentId);

export const usePreviewAvailable = (environmentId: EnvironmentId | null): boolean =>
  useEnvironmentSupportsServerBrowser(environmentId);
