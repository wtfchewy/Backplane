/** What a launch asks for: `--open-thread`, `--open-settings`, a hub to use, or a link. */
import * as Path from "node:path";

export interface Launch {
  /** The home whose hub asked: its tray opens its own hub, whichever one the window is on. */
  readonly home?: string;
  readonly link?: string;
}

/** `backplane://…` and the two names earlier builds answered to. */
export function hubLink(raw: unknown): string | null {
  const match =
    typeof raw === "string" ? /^(?:backplane|bpgpui|backplane-gpui):\/\/(.+)$/iu.exec(raw) : null;
  return match ? `backplane://${match[1]}` : null;
}

export const isPairingLink = (link: string): boolean => /^backplane:\/\/pair\b/iu.test(link);

export function readLaunch(argv: ReadonlyArray<string>): Launch {
  const value = (name: string) => {
    const at = argv.findIndex((arg) => arg === name || arg.startsWith(`${name}=`));
    if (at < 0) return undefined;
    const arg = argv[at]!;
    return arg === name ? argv[at + 1] : arg.slice(name.length + 1);
  };
  const thread = value("--open-thread");
  const token = value("--token-file");
  const link = thread
    ? `backplane://thread/${encodeURIComponent(thread)}`
    : argv.includes("--open-settings")
      ? "backplane://settings/general"
      : argv.map(hubLink).find((found) => found !== null);
  return {
    ...(token && Path.isAbsolute(token) && Path.basename(token) === "token"
      ? { home: Path.dirname(token) }
      : {}),
    ...(link ? { link } : {}),
  };
}
