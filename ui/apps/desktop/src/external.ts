/** Which links leave the app: web pages, and the editors a person may open a file in. */
import {
  isLocalEditorFileUrl,
  REMOTE_CAPABLE_EDITOR_IDS,
  remoteSchemeForEditor,
} from "@t3tools/contracts";

const EDITOR_PROTOCOLS = new Set(
  REMOTE_CAPABLE_EDITOR_IDS.flatMap((id) => {
    const scheme = remoteSchemeForEditor(id);
    return scheme === undefined ? [] : [`${scheme}:`];
  }),
);

// Zed embeds [user@]host in the path; reject passwords and ports there.
const ZED_SSH_PATHNAME = /^\/(?:[^/@:]+@)?[^/@:]+\/.*$/u;

const isWeb = (url: URL) => url.protocol === "http:" || url.protocol === "https:";

function isRemoteEditor(url: URL): boolean {
  if (!EDITOR_PROTOCOLS.has(url.protocol) || url.username || url.password) return false;
  switch (url.protocol) {
    case "zed:":
      return url.host === "ssh" && ZED_SSH_PATHNAME.test(url.pathname);
    case "jetbrains:":
      return (
        url.host === "gateway" &&
        url.pathname === "/ssh/environment" &&
        Boolean(url.searchParams.get("h"))
      );
    default:
      return url.host === "vscode-remote" && /^\/ssh-remote\+./u.test(url.pathname);
  }
}

/** A link the app itself may open; null refuses it. */
export function externalUrl(raw: unknown): string | null {
  const url = typeof raw === "string" ? URL.parse(raw) : null;
  return url && (isWeb(url) || isRemoteEditor(url) || isLocalEditorFileUrl(url)) ? url.href : null;
}

/** A link anything on the page may open, such as a popup, which carries no identity. */
export function webUrl(raw: unknown): string | null {
  const url = typeof raw === "string" ? URL.parse(raw) : null;
  return url && isWeb(url) ? url.href : null;
}

export function mailtoAddress(raw: string): string | null {
  const url = URL.parse(raw);
  if (url?.protocol !== "mailto:" || url.pathname === "") return null;
  try {
    return decodeURIComponent(url.pathname);
  } catch {
    return url.pathname;
  }
}

export const originOf = (raw: string): string | null => {
  const url = URL.parse(raw);
  return url && isWeb(url) ? url.origin : null;
};
