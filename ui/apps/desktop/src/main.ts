/**
 * Backplane's desktop app: a window on a hub, which serves the app's pages itself. This process
 * finds the hub (or starts it), shows its page, and gives the page what only a desktop app can.
 */
import * as OS from "node:os";
import * as Path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import * as Electron from "electron";
import { msg } from "gt-i18n";

import * as Channels from "./channels.ts";
import { originOf } from "./external.ts";
import {
  defaultHome,
  ensureHub,
  type HubAddress,
  HubError,
  installHere,
  readPairingLink,
  readSaved,
  writeSaved,
} from "./hub.ts";
import { applyLanguage, m, onLocaleChange } from "./i18n/messages.ts";
import { installPageIpc } from "./ipc.ts";
import { hubLink, isPairingLink, type Launch, readLaunch } from "./launch.ts";
import { setApplicationMenu } from "./menu.ts";
import { readWindowState, savedLanguage } from "./saved.ts";
import type { StartState } from "./start.ts";
import { createMainWindow, type MainWindow } from "./window.ts";

const { app } = Electron;
const START_PAGE = Path.join(import.meta.dirname, "start.html");
/** A hub that already runs answers sooner than this, and then nothing else need show. */
const SHOW_STARTING_AFTER_MS = 400;
/** A hub's page that fails again this soon is said to have failed, not tried once more. */
const FAILED_AGAIN_MS = 5_000;

app.setName("Backplane");
// Not Electron's own choice: on macOS that folder holds the hub's home.
app.setPath(
  "userData",
  process.env.BACKPLANE_APP_DATA || Path.join(app.getPath("appData"), "Backplane", "app"),
);

/** Where the window is, or is trying to be. */
type Place =
  | { readonly kind: "here"; readonly home: string }
  | { readonly kind: "there"; readonly origin: string };

const homeHere = () =>
  process.env.BACKPLANE_HOME || readSaved().home || defaultHome(process.platform, OS.homedir());

function savedPlace(): Place {
  const origin = originOf(readSaved().url ?? "");
  return origin && !process.env.BACKPLANE_HOME
    ? { kind: "there", origin }
    : { kind: "here", home: homeHere() };
}

let main: MainWindow | null = null;
let place: Place = { kind: "here", home: "" };
/** The hub whose page shows; null while the start page does. */
let shown: HubAddress | null = null;
let start: StartState | null = null;
let attempt = 0;
let failedAt = 0;
let linksReady = false;
const links: string[] = [];

// ---- the window ----

function mainWindow(): MainWindow {
  main ??= createMainWindow({
    hubOrigin: () => shown?.origin ?? null,
    onLoadFailed: (url) => {
      if (originOf(url) === null) return;
      const again = Date.now() - failedAt < FAILED_AGAIN_MS;
      failedAt = Date.now();
      // A hub on this computer is started again; one elsewhere can only be asked again.
      if (place.kind === "here" && !again) void open(pathOf(url));
      else showStart(unreachable(place));
    },
    onNavigated: (url, status) => {
      linksReady = false;
      // The hub is starting again, as it does for an update: it has no page to give yet.
      if (status === 503 && originOf(url) !== null) void waitAndOpen(pathOf(url));
    },
    onClosed: () => {
      main = null;
      shown = null;
      start = null;
      attempt += 1;
    },
  });
  return main;
}

const pathOf = (raw: string) => {
  const url = URL.parse(raw);
  url?.searchParams.delete("token");
  return url ? `${url.pathname}${url.search}${url.hash}` : "/";
};

const starting = (): StartState => ({ title: m(msg("Starting Backplane…")), actions: [] });

async function waitAndOpen(path: string): Promise<void> {
  const run = (attempt += 1);
  showStart(starting());
  // For a hub on this computer, opening it waits until it is ready.
  if (place.kind === "there") await sleep(2_000);
  if (run === attempt) await open(path);
}

function load(url: string): void {
  // A failed load reports through did-fail-load.
  void mainWindow()
    .window.loadURL(url)
    .catch(() => {});
}

function showStart(state: StartState): void {
  const drawn = start !== null;
  start = state;
  shown = null;
  if (drawn) main?.window.webContents.send(Channels.START_STATE, state);
  else
    void mainWindow()
      .window.loadFile(START_PAGE)
      .catch(() => {});
}

/** Opens the page at `path` on the hub this window is for, starting the hub when it is here. */
async function open(path = "/", startEmpty = false): Promise<void> {
  const run = (attempt += 1);
  const at = place;
  const current = () => run === attempt;
  mainWindow();
  updateMenu();
  if (at.kind === "there") {
    start = null;
    shown = { origin: at.origin, token: null };
    load(`${at.origin}${path}`);
    return;
  }
  const slow = setTimeout(() => {
    if (current()) showStart(starting());
  }, SHOW_STARTING_AFTER_MS);
  try {
    const hub = await ensureHub({
      home: at.home,
      exeDir: Path.dirname(app.getPath("exe")),
      install: installHere(Path.dirname(app.getPath("exe")), process.resourcesPath),
      startEmpty,
    });
    if (!current()) return;
    start = null;
    shown = hub;
    // The token becomes the cookie every later request carries, and the hub opens the page again
    // without it.
    const url = new URL(path, hub.origin);
    if (hub.token) url.searchParams.set("token", hub.token);
    load(url.href);
  } catch (error) {
    if (current()) showStart(problem(error, at.home));
  } finally {
    clearTimeout(slow);
  }
}

function goTo(next: Place, path?: string): void {
  place = next;
  failedAt = 0;
  links.length = 0;
  void open(path);
}

// ---- the start page ----

const tryAgain = () => ({ id: "retry", label: m(msg("Try Again")) });
const chooseFolder = () => ({ id: "folder", label: m(msg("Choose Another Folder…")) });
const connectElsewhere = () => ({
  id: "elsewhere",
  label: m(msg("Connect to Another Computer…")),
});

function problem(error: unknown, home: string): StartState {
  const { reason, detail } =
    error instanceof HubError ? error : { reason: "stopped" as const, detail: String(error) };
  const title = m(msg("Backplane did not start"));
  switch (reason) {
    case "missing":
      return {
        title,
        detail: m(msg("Part of the app is missing. Install Backplane again.")),
        log: detail,
        actions: [tryAgain(), connectElsewhere()],
      };
    case "stopped":
      return {
        title,
        detail: m(msg("The hub stopped while it was starting.")),
        ...(detail ? { log: detail } : {}),
        actions: [tryAgain(), chooseFolder(), connectElsewhere()],
      };
    case "silent":
      return {
        title,
        detail: m(msg("The hub has not answered for a minute. Its log is here:")),
        log: detail,
        actions: [tryAgain(), connectElsewhere()],
      };
    case "elsewhere":
      return {
        title: m(msg("Your data is in another folder")),
        detail: m(
          msg`Backplane is set to use ${{ folder: home }}, which is empty. You used this one before:`,
        ),
        log: detail,
        actions: [
          { id: "before", label: m(msg("Use That Folder")) },
          { id: "empty", label: m(msg("Start Empty")) },
        ],
      };
    case "folder":
      return {
        title: m(msg("This folder cannot be used")),
        detail: m(msg`Backplane keeps its data in ${{ folder: home }}.`),
        log: detail,
        actions: [chooseFolder(), tryAgain()],
      };
    case "ports":
      return {
        title,
        detail: m(
          msg`Other programs use every port from ${{ first: "3800" }} to ${{ last: "3899" }}. Close one and try again.`,
        ),
        actions: [tryAgain(), connectElsewhere()],
      };
  }
}

function unreachable(at: Place): StartState {
  if (at.kind === "here") {
    return {
      title: m(msg("Backplane did not answer")),
      detail: m(msg("The hub on this computer started, but its page did not open.")),
      actions: [tryAgain(), connectElsewhere()],
    };
  }
  return {
    title: m(msg`Cannot reach ${{ address: URL.parse(at.origin)?.host ?? at.origin }}`),
    detail: m(msg("Check that the computer is on and that both are on the same network.")),
    actions: [tryAgain(), { id: "here", label: m(msg("Use This Computer")) }, connectElsewhere()],
  };
}

const connectForm = (value = "", error?: string): StartState => ({
  title: m(msg("Connect to another computer")),
  detail: m(
    msg(
      "On that computer, open Settings, then Machines, and copy its pairing link. Paste it here.",
    ),
  ),
  input: {
    label: m(msg("Pairing link or address")),
    placeholder: "http://desk.example.ts.net:3800/pair#…",
    submit: { id: "connect", label: m(msg("Connect")) },
    value,
    ...(error ? { error } : {}),
  },
  actions: [{ id: "back", label: m(msg("Cancel")) }],
});

function connect(text: string): boolean {
  const link = readPairingLink(text);
  if (!link) return false;
  writeSaved({ ...readSaved(), url: link.origin });
  const page = link.page ?? link.origin;
  goTo({ kind: "there", origin: link.origin }, pathOf(page));
  return true;
}

function useThisComputer(home = homeHere()): void {
  const { url: _, ...saved } = readSaved();
  writeSaved(saved);
  goTo({ kind: "here", home });
}

async function pickHome(): Promise<void> {
  const { filePaths } = await Electron.dialog.showOpenDialog(mainWindow().window, {
    properties: ["openDirectory", "createDirectory"],
    defaultPath: place.kind === "here" ? place.home : homeHere(),
  });
  const home = filePaths[0];
  if (!home) return;
  writeSaved({ home });
  goTo({ kind: "here", home });
}

function onStartAction(id: unknown, text: unknown): void | Promise<void> {
  switch (id) {
    case "retry":
    case "back":
      failedAt = 0;
      return open();
    case "here":
      return useThisComputer();
    case "elsewhere":
      return showStart(connectForm());
    case "connect":
      if (typeof text === "string" && !connect(text)) {
        showStart(connectForm(text, m(msg("This is not a pairing link or an address."))));
      }
      return;
    case "folder":
      return pickHome();
    case "empty":
      return open("/", true);
    case "before": {
      const home = start?.log;
      if (!home) return;
      writeSaved({ home });
      return goTo({ kind: "here", home });
    }
  }
}

// ---- links, and what a second launch asks for ----

function sendLinks(): void {
  if (!linksReady || !main) return;
  for (const link of links.splice(0)) main.window.webContents.send(Channels.OPEN_LINK, link);
}

async function askToConnect(link: string): Promise<void> {
  const pairing = readPairingLink(link);
  if (!pairing) return;
  // Any web page can open this link, so the person decides.
  const { response } = await Electron.dialog.showMessageBox(mainWindow().window, {
    type: "question",
    message: m(msg`Connect to ${{ address: URL.parse(pairing.origin)!.host }}?`),
    detail: m(msg("Connect only to a computer you know. This window then works on that computer.")),
    buttons: [m(msg("Connect")), m(msg("Cancel"))],
    defaultId: 1,
    cancelId: 1,
  });
  if (response === 0) connect(link);
}

function openLink(link: string): void {
  if (isPairingLink(link)) {
    void askToConnect(link);
    return;
  }
  links.push(link);
  sendLinks();
}

function reveal(): void {
  if (main) main.reveal();
  else void open();
}

function follow({ home, link }: Launch): void {
  if (home && !(place.kind === "here" && place.home === home)) goTo({ kind: "here", home });
  else reveal();
  if (link) openLink(link);
}

// ---- the menu ----

function updateMenu(): void {
  setApplicationMenu({
    action: (name) => {
      if (!main) void open();
      else if (shown) {
        main.reveal();
        main.window.webContents.send(Channels.MENU_ACTION, name);
      }
    },
    zoom: (direction) => main?.zoom(direction),
    reload: (force) => {
      const contents = main?.window.webContents;
      if (!shown) void open();
      else if (force) contents?.reloadIgnoringCache();
      else contents?.reload();
    },
    toggleDevTools: () => main?.window.webContents.toggleDevTools(),
    connectElsewhere: () => {
      attempt += 1;
      showStart(connectForm());
    },
    useThisComputer: place.kind === "there" ? () => useThisComputer() : null,
  });
}

// ---- starting ----

const launch = readLaunch(process.argv.slice(1));
// A link that starts the app on macOS comes before it is ready.
app.on("open-url", (event, url) => {
  event.preventDefault();
  const link = hubLink(url);
  if (!link) return;
  if (app.isReady()) follow({ link });
  else links.push(link);
});

// Chromium reorders a second launch's arguments, so it sends what it read from them itself.
if (!app.requestSingleInstanceLock(launch)) {
  app.quit();
} else {
  app.on("second-instance", (_event, _argv, _cwd, asked) => follow((asked ?? {}) as Launch));
  app.on("activate", reveal);
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  void app.whenReady().then(async () => {
    if (process.platform === "win32") {
      app.setAppUserModelId("works.backplane.gpui");
      if (app.isPackaged) app.setAsDefaultProtocolClient("backplane");
    }
    app.setAboutPanelOptions({ applicationName: app.getName() });
    Electron.nativeTheme.themeSource = readWindowState().theme;
    Electron.nativeTheme.on("updated", () => main?.syncAppearance());
    Electron.powerMonitor.on("resume", () => {
      main?.window.webContents.send(Channels.SYSTEM_RESUME);
    });
    installPageIpc({
      main: () => main,
      hubOrigin: () => shown?.origin ?? null,
      linksReady: () => {
        linksReady = true;
        sendLinks();
      },
      hubQuit: () => {
        if (place.kind === "here") app.quit();
      },
    });
    const fromStart = (event: Electron.IpcMainInvokeEvent) =>
      start !== null && main !== null && event.senderFrame === main.window.webContents.mainFrame;
    Electron.ipcMain.handle(Channels.START_STATE, (event) => (fromStart(event) ? start : null));
    Electron.ipcMain.handle(Channels.START_ACTION, (event, id: unknown, text: unknown) =>
      fromStart(event) ? onStartAction(id, text) : undefined,
    );

    // Before the first menu, so that it is never in English first.
    await applyLanguage(savedLanguage()).catch((error: unknown) => console.warn(error));
    place = launch.home ? { kind: "here", home: launch.home } : savedPlace();
    updateMenu();
    onLocaleChange(updateMenu);
    const waiting = links.splice(0);
    void open();
    for (const link of [...waiting, ...(launch.link ? [launch.link] : [])]) openLink(link);
  });
}
