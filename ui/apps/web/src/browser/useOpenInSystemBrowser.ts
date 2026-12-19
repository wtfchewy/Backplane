import type { EnvironmentId } from "@t3tools/contracts";
import { isWildcardHost } from "@t3tools/shared/hostClassification";
import { isLoopbackHost } from "@t3tools/shared/preview";
import { msg, useMessages } from "gt-react";

import { readLocalApi } from "~/localApi";

import { resolveReachableExternalServerUrl } from "./browserTargetResolver";

/** The port of an http(s) URL on a loopback or wildcard host; null for any other URL. */
export function loopbackWebPort(url: string): number | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!isLoopbackHost(parsed.hostname) && !isWildcardHost(parsed.hostname)) return null;
    return Number(parsed.port || (parsed.protocol === "https:" ? 443 : 80));
  } catch {
    return null;
  }
}

/**
 * Opens a URL from an environment's output in the system browser. That browser reaches another
 * machine's loopback only through the environment's private address, so those URLs open through
 * it or not at all.
 */
export function useOpenInSystemBrowser(
  environmentId: EnvironmentId | null,
): (url: string) => Promise<void> {
  const m = useMessages();
  return async (url) => {
    const api = readLocalApi();
    if (!api) throw new Error(m(msg("Link opening is unavailable.")));
    const port = loopbackWebPort(url);
    if (environmentId === null || port === null) {
      await api.shell.openExternal(url);
      return;
    }
    let reachable: string;
    try {
      reachable = resolveReachableExternalServerUrl(environmentId, url);
    } catch {
      throw new Error(
        m(msg`localhost:${{ port }} runs on another computer, and can't be reached from this one.`),
      );
    }
    await api.shell.openExternal(reachable);
  };
}
