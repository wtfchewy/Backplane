/**
 * The hub this window is on. `launch.json` in this device's settings folder names the home whose
 * hub runs here, or a hub on another computer. A home's hub is started beside this app (under the
 * guard, when installed) and keeps running when the window closes; `<home>/hub.lock` is how the
 * next launch finds it. The files and their meaning are the earlier desktop client's, so an
 * installed copy that becomes this app stays on its home.
 */
import * as ChildProcess from "node:child_process";
import * as FS from "node:fs";
import * as Net from "node:net";
import * as OS from "node:os";
import * as Path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const FIRST_PORT = 3800;
const LAST_PORT = 3899;
const SILENT_AFTER_MS = 60_000;
const EXE = process.platform === "win32" ? ".exe" : "";

/** Why the hub is not up; `log` is its own last line. */
export class HubError extends Error {
  readonly reason: "missing" | "stopped" | "silent" | "elsewhere" | "folder" | "ports";
  readonly detail: string;
  constructor(reason: HubError["reason"], detail = "") {
    super(`${reason}: ${detail}`);
    this.reason = reason;
    this.detail = detail;
  }
}

export interface Saved {
  /** The home this device runs its hub in. */
  readonly home?: string;
  /** A hub on another computer: its address. */
  readonly url?: string;
}

/** Where the window goes: the address, and the token that signs it in on this computer's own hub. */
export interface HubAddress {
  readonly origin: string;
  readonly token: string | null;
}

const env = (name: string) => process.env[name]?.trim() || undefined;

const readText = (path: string) => {
  try {
    return FS.readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};

const readJson = (path: string): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(FS.readFileSync(path, "utf8"));
    return typeof value === "object" && value !== null ? { ...value } : {};
  } catch {
    return {};
  }
};

const isFile = (path: string) => FS.statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

// ---- this device's settings ----

export function configDir(): string {
  const named = env("BACKPLANE_GPUI_CONFIG");
  if (named) return named;
  const base =
    env("XDG_CONFIG_HOME") ??
    (process.platform === "win32" ? env("APPDATA") : undefined) ??
    Path.join(OS.homedir(), ".config");
  return Path.join(base, "backplane-gpui");
}

const savedPath = () => Path.join(configDir(), "launch.json");

export function readSaved(): Saved {
  const { home, url } = readJson(savedPath());
  return {
    ...(typeof home === "string" && home ? { home } : {}),
    ...(typeof url === "string" && url ? { url } : {}),
  };
}

/** Keeps what else the file holds: the earlier client's token file for a hub elsewhere. */
export function writeSaved(saved: Saved): void {
  const path = savedPath();
  FS.mkdirSync(Path.dirname(path), { recursive: true });
  const next = { ...readJson(path), home: saved.home ?? "", url: saved.url ?? "" };
  FS.writeFileSync(`${path}.new`, JSON.stringify(next, null, 2));
  FS.renameSync(`${path}.new`, path);
}

export function defaultHome(platform: NodeJS.Platform, user: string): string {
  switch (platform) {
    case "darwin":
      return Path.posix.join(user, "Library/Application Support/Backplane/hub");
    case "win32":
      return Path.win32.join(user, "AppData", "Roaming", "Backplane", "hub");
    default:
      return Path.posix.join(user, ".backplane/hub");
  }
}

// ---- finding a hub that runs ----

const hasData = (home: string) => isFile(Path.join(home, "events.jsonl"));

/** `<home>/hub.lock` is "<pid> <port> flock". */
export function lockPort(text: string | undefined): number | null {
  const port = Number(text?.trim().split(/\s+/u)[1]);
  return Number.isInteger(port) && port > 0 && port < 65_536 ? port : null;
}

/** A hub that is still reading its data answers 503 to everything until it is done. */
async function ask(port: number): Promise<"ready" | "starting" | null> {
  try {
    const reply = await fetch(`http://127.0.0.1:${port}/hello`, {
      signal: AbortSignal.timeout(2_000),
    });
    await reply.body?.cancel();
    return reply.status === 503 ? "starting" : "ready";
  } catch {
    return null;
  }
}

async function runningHub(home: string): Promise<HubAddress | "starting" | null> {
  const token = readText(Path.join(home, "token"))?.trim();
  if (!token) return null;
  // A guard names its hub's port before the hub has written its own lock.
  const guarded = Number(readJson(Path.join(home, "guard", "status.json")).port);
  const ports = [lockPort(readText(Path.join(home, "hub.lock"))), guarded || null];
  for (const port of new Set(ports)) {
    const answer = port === null ? null : await ask(port);
    if (answer === "starting") return answer;
    if (answer) return { origin: `http://127.0.0.1:${port}`, token };
  }
  return null;
}

/** A new hub on an empty home looks like lost data when this device's last one has some. */
export function homeUsedBefore(home: string, hubs: Record<string, unknown>): string | null {
  if (hasData(home) || !Array.isArray(hubs.hubs)) return null;
  for (const hub of hubs.hubs as ReadonlyArray<Record<string, unknown>>) {
    if (hub?.key !== "local" || typeof hub.token_file !== "string" || !hub.token_file) continue;
    const before = Path.dirname(hub.token_file);
    return before !== home && hasData(before) ? before : null;
  }
  return null;
}

// ---- the programs ----

export interface Install {
  readonly guard: string;
  readonly prefix: string;
}

/**
 * The install this app belongs to: the folder that holds `CURRENT`, `builds/` and the guard.
 * `named` is what the installer wrote inside the app; a build inside `builds/<tag>/` finds it above.
 */
export function findInstall(
  exeDir: string,
  named: string | undefined,
  standard: string,
): Install | null {
  const above: string[] = [];
  for (let at = exeDir; Path.dirname(at) !== at; at = Path.dirname(at)) {
    if (Path.basename(at) === "builds") above.push(Path.dirname(at));
  }
  for (const prefix of [...above, ...(named ? [named] : []), standard]) {
    const guard = Path.join(prefix, `backplane${EXE}`);
    if (isFile(guard) && isFile(Path.join(prefix, "CURRENT"))) return { guard, prefix };
  }
  return null;
}

export function installHere(exeDir: string, resources: string): Install | null {
  if (env("BACKPLANE_HUB_BIN")) return null;
  const standard =
    process.platform === "win32"
      ? Path.join(env("LOCALAPPDATA") ?? OS.homedir(), "Backplane")
      : Path.join(OS.homedir(), ".local/share/backplane");
  const named = readText(Path.join(resources, "prefix"))?.split("\n")[0]?.trim();
  return findInstall(exeDir, named, standard);
}

/** The hub beside this app: a build tree, or a package with no guard. */
function hubProgram(exeDir: string): string {
  const named = env("BACKPLANE_HUB_BIN");
  if (named) return named;
  // An unpacked release has the hub beside `desktop/`, which holds this app (scripts/package.mjs).
  for (const up of [".", "..", "../../../../.."]) {
    const bin = Path.resolve(exeDir, up, `backplane-hub${EXE}`);
    if (isFile(bin)) return bin;
  }
  throw new HubError("missing", exeDir);
}

const canListen = (port: number) =>
  new Promise<boolean>((resolve) => {
    const server = Net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });

async function freePort(): Promise<number> {
  for (let port = FIRST_PORT; port <= LAST_PORT; port += 1) {
    if (await canListen(port)) return port;
  }
  throw new HubError("ports");
}

/**
 * Linux: the hub in a scope of its own, so that running out of memory in something it started does
 * not make systemd stop it as well. Empty where no user manager answers.
 */
function hubScope(): ReadonlyArray<string> {
  if (process.platform !== "linux" || env("BACKPLANE_NO_SCOPE")) return [];
  const base = ["--user", "--scope", "-q", "--collect"];
  // Older versions of systemd know one of these properties, or neither.
  const properties = ["OOMPolicy=continue", "ManagedOOMPreference=avoid"].flatMap((property) => {
    const { status } = ChildProcess.spawnSync(
      "systemd-run",
      [...base, "-p", property, "--", "true"],
      {
        timeout: 3_000,
      },
    );
    return status === 0 ? ["-p", property] : [];
  });
  return properties.length > 0 ? ["systemd-run", ...base, ...properties, "--"] : [];
}

/** What the hub and its agents inherit: this app's environment without what is Electron's own. */
export function hubEnvironment(from: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(from).filter(
      ([name]) => !/^(?:ELECTRON_|CHROME_|CFProcessPath$|GOOGLE_API_KEY$)/u.test(name),
    ),
  );
}

const lastLine = (path: string) =>
  (readText(path) ?? "")
    .split("\n")
    .findLast((line) => line.trim())
    ?.slice(0, 200) ?? "";

async function startHub(home: string, exeDir: string, install: Install | null) {
  const port = Number(env("BACKPLANE_PORT")) || (await freePort());
  const bin = install?.guard ?? hubProgram(exeDir);
  const where = ["--home", home, "--port", String(port), "--host", "127.0.0.1"];
  // The guard starts the hub of CURRENT and owns it from here: restarts, updates, going back.
  const args = install
    ? ["hub", "run", ...where, "--builds", install.prefix, "--default", "--", "--foreground"]
    : [...where, "--foreground"];
  if (env("BACKPLANE_NO_TAILSCALE")) args.push("--no-tailscale");
  const [program, ...rest] = [...hubScope(), bin, ...args] as [string, ...string[]];

  const logPath = Path.join(home, "hub.log");
  const log = FS.openSync(logPath, "a");
  let ended: string | null = null;
  const child = ChildProcess.spawn(program, rest, {
    cwd: OS.homedir(),
    detached: true,
    env: hubEnvironment(process.env),
    stdio: ["ignore", log, log],
    windowsHide: true,
  });
  FS.closeSync(log);
  child.once("error", (error) => (ended = error.message));
  child.once("exit", (code) => (ended = lastLine(logPath) || `exit ${code ?? "?"}`));
  child.unref();

  return untilReady(home, () => ended);
}

/** Reading a large home can take minutes, so only silence counts against the hub. */
async function untilReady(home: string, ended: () => string | null): Promise<HubAddress> {
  let heard = Date.now();
  while (Date.now() - heard < SILENT_AFTER_MS) {
    const hub = await runningHub(home);
    if (hub === "starting") heard = Date.now();
    else if (hub) return hub;
    const why = ended();
    if (why !== null) throw new HubError("stopped", why);
    await sleep(100);
  }
  throw new HubError("silent", Path.join(home, "hub.log"));
}

export interface HubHere {
  readonly home: string;
  readonly exeDir: string;
  readonly install: Install | null;
  /** Start in a home with no data although this device's last one has some. */
  readonly startEmpty?: boolean;
}

/** The hub for this home: the one that runs, or a new one. */
export async function ensureHub({
  home,
  exeDir,
  install,
  startEmpty = false,
}: HubHere): Promise<HubAddress> {
  if (!Path.isAbsolute(home)) throw new HubError("folder", home);
  const running = await runningHub(home);
  if (running === "starting") return untilReady(home, () => null);
  if (running) return running;
  const before = startEmpty
    ? null
    : homeUsedBefore(home, readJson(Path.join(configDir(), "hubs.json")));
  if (before) throw new HubError("elsewhere", before);
  try {
    FS.mkdirSync(home, { recursive: true });
  } catch (error) {
    throw new HubError("folder", error instanceof Error ? error.message : home);
  }
  return startHub(home, exeDir, install);
}

// ---- a hub on another computer ----

export interface PairingLink {
  readonly origin: string;
  /** The page that pairs, its secret after the `#` as the hub wrote it; null for a bare address. */
  readonly page: string | null;
}

/** What a person pasted: an address, a hub's pairing link, or the same inside `backplane://pair?url=`. */
export function readPairingLink(text: string): PairingLink | null {
  let raw = text.trim();
  if (/^(?:backplane|bpgpui|backplane-gpui):\/\//iu.test(raw)) {
    const inner = new URLSearchParams(raw.split("?").slice(1).join("?")).get("url");
    if (!inner) return null;
    raw = inner;
  }
  if (raw === "" || /\s/u.test(raw)) return null;
  const url = URL.parse(raw.includes("://") ? raw : `http://${raw}`);
  if (!url || !/^https?:$/u.test(url.protocol) || url.username || url.password) return null;
  const secret = new URLSearchParams(url.hash.slice(1));
  const invite = secret.get("invite") ?? secret.get("code");
  return { origin: url.origin, page: invite ? `${url.origin}/pair${url.hash}` : null };
}
