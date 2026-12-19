/**
 * The main window and the thread pop-outs its page opens. What a window does here (its title bar,
 * zoom, keys, menus, links, recovery) is T3 Code's desktop app, without what Backplane has no use for.
 */
import * as Path from "node:path";

import * as Electron from "electron";
import { msg } from "gt-i18n";

import { makeAltMenuTap } from "./AltMenuTap.ts";
import { holdBackgroundThrottlingOff } from "./backgroundThrottling.ts";
import { DEFAULT_SIZE, MIN_SIZE, normalOnDisplay, readBounds, restorable } from "./bounds.ts";
import * as Channels from "./channels.ts";
import { externalUrl, mailtoAddress, originOf, webUrl } from "./external.ts";
import { m } from "./i18n/messages.ts";
import { makeQuitShortcutHandler } from "./QuitHold.ts";
import { quitConfirmation, readWindowState, writeWindowState } from "./saved.ts";
import { resolveSpellCheckerLanguages } from "./SpellCheckerLanguages.ts";

const MAC = process.platform === "darwin";
const WINDOWS = process.platform === "win32";

// Match --workspace-topbar-height in apps/web/src/index.css; macOS buttons stay 14 points at any zoom.
const TOPBAR_HEIGHT = 52;
const WINDOWS_TITLEBAR_HEIGHT = 40;
const MAC_BUTTON_RADIUS = 7;
const SAVE_BOUNDS_AFTER_MS = 500;
// Wide enough for the right panel to sit beside the chat instead of opening as a sheet.
const POPOUT_SIZE = { width: 1080, height: 800 } as const;
const RECOVERY_DELAY_MS = 500;
const RECOVERY_ATTEMPTS = 3;
const RECOVERY_WINDOW_MS = 60_000;

export type Zoom = "in" | "out" | "reset";

export interface MainWindow {
  readonly window: Electron.BrowserWindow;
  readonly zoom: (direction: Zoom) => void;
  /** Lets the page's next `window.open("about:blank", name)` become a pop-out. */
  readonly allowPopout: (name: string) => void;
  readonly popout: (name: string) => Electron.BrowserWindow | undefined;
  readonly syncAppearance: () => void;
  /** Shows the window; the first time, once its page has something to show. */
  readonly reveal: () => void;
}

export interface MainWindowHooks {
  /** The hub whose pages may stay in this window; null while the start page shows. */
  readonly hubOrigin: () => string | null;
  readonly onLoadFailed: (url: string) => void;
  /** A new page has replaced the one that listened. */
  readonly onNavigated: (url: string, status: number) => void;
  readonly onClosed: () => void;
}

const background = () => (Electron.nativeTheme.shouldUseDarkColors ? "#000000" : "#ffffff");

function titleBar(): Pick<
  Electron.BrowserWindowConstructorOptions,
  "titleBarOverlay" | "titleBarStyle" | "trafficLightPosition"
> {
  if (MAC) {
    return {
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 16, y: TOPBAR_HEIGHT / 2 - MAC_BUTTON_RADIUS },
    };
  }
  return { titleBarStyle: "hidden", titleBarOverlay: titleBarOverlay() };
}

const titleBarOverlay = () => ({
  color: "#01000000", // #00000000 does not work correctly on Linux
  height: WINDOWS ? WINDOWS_TITLEBAR_HEIGHT : TOPBAR_HEIGHT,
  symbolColor: Electron.nativeTheme.shouldUseDarkColors ? "#f8fafc" : "#1f2937",
});

function syncMacButtons(window: Electron.BrowserWindow): void {
  if (!MAC || window.isDestroyed() || window.isFullScreen()) return;
  window.setWindowButtonPosition({
    x: 16,
    y: Math.round((TOPBAR_HEIGHT * window.webContents.getZoomFactor()) / 2 - MAC_BUTTON_RADIUS),
  });
}

export function openExternal(raw: unknown): Promise<boolean> {
  const url = externalUrl(raw);
  if (url === null) return Promise.resolve(false);
  return Electron.shell.openExternal(url).then(
    () => true,
    () => false,
  );
}

function installContextMenu(window: Electron.BrowserWindow): void {
  const contents = window.webContents;
  contents.on("context-menu", (event, params) => {
    event.preventDefault();
    if (contents.isDestroyed() || window.isDestroyed()) return;
    const menu: Electron.MenuItemConstructorOptions[] = [];
    const section = (...items: Electron.MenuItemConstructorOptions[]) => {
      if (items.length > 0) menu.push(...items, { type: "separator" });
    };

    if (params.misspelledWord) {
      const suggestions = params.dictionarySuggestions.slice(0, 5);
      section(
        ...(suggestions.length > 0
          ? suggestions.map((label) => ({
              label,
              click: () => contents.replaceMisspelling(label),
            }))
          : [{ label: m(msg("No suggestions")), enabled: false }]),
      );
    }
    if (externalUrl(params.linkURL)) {
      section({
        label: m(msg("Copy Link")),
        click: () => void Electron.clipboard.writeText(params.linkURL),
      });
    }
    const address = mailtoAddress(params.linkURL);
    if (address !== null) {
      section({
        label: m(msg("Copy Email Address")),
        click: () => void Electron.clipboard.writeText(address),
      });
    }
    if (params.mediaType === "image") {
      section({
        label: m(msg("Copy Image")),
        click: () => contents.copyImageAt(params.x, params.y),
      });
    }
    menu.push(
      {
        role: "cut",
        label: m(msg({ context: "Edit menu item" })`Cut`),
        enabled: params.editFlags.canCut,
      },
      {
        role: "copy",
        label: m(msg({ context: "Edit menu item" })`Copy`),
        enabled: params.editFlags.canCopy,
      },
      {
        role: "paste",
        label: m(msg({ context: "Edit menu item" })`Paste`),
        enabled: params.editFlags.canPaste,
      },
      {
        role: "selectAll",
        label: m(msg({ context: "Edit menu item" })`Select All`),
        enabled: params.editFlags.canSelectAll,
      },
    );
    Electron.Menu.buildFromTemplate(menu).popup({
      window,
      ...(params.frame ? { frame: params.frame } : {}),
      sourceType: params.menuSourceType,
    });
  });
}

/** Saves where the window is, a moment after it stops moving. */
function keepBounds(window: Electron.BrowserWindow): void {
  let last: { bounds: Electron.Rectangle; maximized: boolean } | null = null;
  let timer: NodeJS.Timeout | undefined;
  const now = () => {
    // A minimized window reports a stale place on some systems, so it keeps the one before.
    if (window.isDestroyed() || window.isMinimized()) return last;
    const maximized = window.isMaximized();
    const bounds =
      maximized || window.isFullScreen()
        ? normalOnDisplay(
            window.getNormalBounds(),
            window.getBounds(),
            Electron.screen.getAllDisplays().map((display) => display.bounds),
          )
        : window.getBounds();
    const { x, y, width, height } = bounds;
    const whole = readBounds({
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(width),
      height: Math.round(height),
    });
    last = whole && { bounds: whole, maximized };
    return last;
  };
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    const state = now();
    if (state) writeWindowState(state);
  };
  const later = () => {
    now();
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_BOUNDS_AFTER_MS);
  };
  window.on("resize", later);
  window.on("move", later);
  window.on("maximize", later);
  window.on("unmaximize", later);
  window.on("close", save);
}

export function createMainWindow(hooks: MainWindowHooks): MainWindow {
  const saved = readWindowState();
  const displays = Electron.screen.getAllDisplays().map((display) => display.bounds);
  const icon = MAC
    ? {}
    : { icon: Path.join(process.resourcesPath, WINDOWS ? "icon.ico" : "icon.png") };
  const name = Electron.app.getName();
  const window = new Electron.BrowserWindow({
    ...(restorable(saved.bounds, displays) ?? DEFAULT_SIZE),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    autoHideMenuBar: true,
    ...(MAC ? { disableAutoHideCursor: true } : {}),
    backgroundColor: background(),
    ...icon,
    title: name,
    ...titleBar(),
    webPreferences: {
      preload: Path.join(import.meta.dirname, "preload.cjs"),
      // Throttling a hidden page stalls its first paint; it returns at the first reveal.
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // A full screen element takes the screen through HTML_FULLSCREEN instead.
      disableHtmlFullscreenWindowResize: true,
    },
  });
  const contents = window.webContents;
  const send = (channel: string, ...args: unknown[]) => {
    if (!window.isDestroyed()) contents.send(channel, ...args);
  };

  // ---- pop-outs: empty windows this page draws into, so they share its process and state ----

  const allowed = new Set<string>();
  const popouts = new Map<string, Electron.BrowserWindow>();
  const closePopouts = () => {
    for (const popout of popouts.values()) popout.destroy();
  };
  const refuseAndOpen = ({ url }: { readonly url: string }) => {
    const web = webUrl(url);
    if (web) void Electron.shell.openExternal(web).catch(() => {});
    return { action: "deny" } as const;
  };
  contents.setWindowOpenHandler((details) => {
    if (details.url !== "about:blank" || !allowed.delete(details.frameName)) {
      return refuseAndOpen(details);
    }
    const { workAreaSize } = Electron.screen.getDisplayMatching(window.getBounds());
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: Math.min(POPOUT_SIZE.width, workAreaSize.width),
        height: Math.min(POPOUT_SIZE.height, workAreaSize.height),
        minWidth: MIN_SIZE.width,
        minHeight: MIN_SIZE.height,
        autoHideMenuBar: true,
        backgroundColor: background(),
        ...icon,
        ...titleBar(),
      },
    };
  });

  const onQuitKey = makeQuitShortcutHandler({
    platform: process.platform,
    // Only the app's page draws the hint that says to keep holding.
    getMode: () => Promise.resolve(hooks.hubOrigin() === null ? "direct" : quitConfirmation()),
    notify: (hint) => send(Channels.QUIT_SHORTCUT, hint),
    // The window keeps the keyboard until the keys are up, so their repeats reach no other app.
    concealWindow: () => {
      if (window.isDestroyed()) return;
      if (window.isFullScreen()) window.setFullScreen(false);
      window.setOpacity(0);
    },
    quit: () => Electron.app.quit(),
  });

  contents.on("did-create-window", (popout, { frameName }) => {
    popouts.set(frameName, popout);
    // A covered page stops its frames and timers, which would freeze every pop-out it draws.
    holdBackgroundThrottlingOff(contents, "thread-popouts", true);
    popout.webContents.setZoomLevel(contents.getZoomLevel());
    installContextMenu(popout);
    if (MAC) {
      syncMacButtons(popout);
      // One opened from a full screen window starts full screen without an event of its own.
      if (popout.isFullScreen()) send(Channels.FULLSCREEN, true, frameName);
      popout.on("enter-full-screen", () => send(Channels.FULLSCREEN, true, frameName));
      popout.on("leave-full-screen", () => {
        syncMacButtons(popout);
        send(Channels.FULLSCREEN, false, frameName);
      });
    }
    popout.webContents.setWindowOpenHandler(refuseAndOpen);
    popout.webContents.on("before-input-event", onQuitKey);
    // The document must stay the empty one the page draws into.
    popout.webContents.on("will-navigate", (event, url) => {
      event.preventDefault();
      void openExternal(url);
    });
    popout.once("closed", () => {
      popouts.delete(frameName);
      if (popouts.size === 0 && !window.isDestroyed()) {
        holdBackgroundThrottlingOff(contents, "thread-popouts", false);
      }
    });
  });

  // ---- links and permissions ----

  contents.on("will-navigate", (event, url) => {
    const origin = originOf(url);
    if (origin !== null && origin === hooks.hubOrigin()) return;
    event.preventDefault();
    void openExternal(url);
  });
  // Chromium asks this before it hands a link to another app, and grants it when nothing answers.
  contents.session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    if (permission === "openExternal") return callback(false);
    callback(
      permission === "fullscreen" ||
        permission === "clipboard-sanitized-write" ||
        originOf(details.requestingUrl) === hooks.hubOrigin(),
    );
  });

  // ---- keys, scrolling, zoom ----

  // macOS's own checker follows the system's languages; elsewhere Chromium keeps en-US.
  if (!MAC) {
    const languages = resolveSpellCheckerLanguages(
      contents.session.getSpellCheckerLanguages(),
      Electron.app.getPreferredSystemLanguages(),
      contents.session.availableSpellCheckerLanguages,
    );
    if (languages) contents.session.setSpellCheckerLanguages(languages);
  }
  const altMenuTap = MAC
    ? undefined
    : makeAltMenuTap(() => {
        if (window.isDestroyed()) return;
        const y = WINDOWS ? WINDOWS_TITLEBAR_HEIGHT : TOPBAR_HEIGHT;
        Electron.Menu.getApplicationMenu()?.popup({ window, x: 0, y });
      });
  if (altMenuTap) window.on("blur", () => altMenuTap.reset());
  contents.on("before-input-event", (event, input) => {
    onQuitKey(event, input);
    if (window.isDestroyed()) return;
    altMenuTap?.onKey(input);
    // Cmd/Ctrl+W closes a tab or panel of the page, never the window; held, only the first.
    const closes =
      (MAC ? input.meta : input.control) &&
      !input.alt &&
      !input.shift &&
      input.key.toLowerCase() === "w" &&
      hooks.hubOrigin() !== null;
    contents.setIgnoreMenuShortcuts(closes);
    if (closes && input.type === "keyDown" && input.isAutoRepeat) event.preventDefault();
  });
  contents.on("input-event", (_event, input) => {
    if (input.type === "mouseDown" || input.type === "mouseWheel") altMenuTap?.disarm();
    if (input.type === "gestureScrollBegin") send(Channels.TRACKPAD_SCROLL_BEGIN);
    else if (input.type === "gestureScrollEnd") send(Channels.TRACKPAD_SCROLL_END);
  });
  const zoom = (direction: Zoom) => {
    if (window.isDestroyed()) return;
    const level = contents.getZoomLevel();
    contents.setZoomLevel(direction === "reset" ? 0 : level + (direction === "in" ? 0.5 : -0.5));
    syncMacButtons(window);
    for (const popout of popouts.values()) {
      popout.webContents.setZoomLevel(contents.getZoomLevel());
      syncMacButtons(popout);
    }
  };
  // Ctrl+wheel goes past the menu.
  contents.on("zoom-changed", (_event, direction) => zoom(direction));

  installContextMenu(window);
  keepBounds(window);
  window.on("page-title-updated", (event, title) => {
    if (title.trim() !== "") return;
    event.preventDefault();
    window.setTitle(name);
  });
  if (MAC) {
    // Mouse drivers can send Back and Forward as swipes instead of buttons.
    window.on("swipe", (_event, direction) => {
      const history = contents.navigationHistory;
      if (direction === "left" && history.canGoBack()) history.goBack();
      else if (direction === "right" && history.canGoForward()) history.goForward();
    });
    window.on("enter-full-screen", () => send(Channels.FULLSCREEN, true));
    window.on("leave-full-screen", () => {
      syncMacButtons(window);
      send(Channels.FULLSCREEN, false);
    });
  }

  // ---- loading, and a page that dies ----

  contents.on("did-navigate", (_event, url, status) => {
    closePopouts();
    hooks.onNavigated(url, status);
  });
  contents.on("did-finish-load", () => syncMacButtons(window));
  contents.on("did-fail-load", (_event, code, _description, url, isMainFrame) => {
    // -3: another load took its place.
    if (isMainFrame && code !== -3) hooks.onLoadFailed(url);
  });
  let recoveries: number[] = [];
  contents.on("render-process-gone", (_event, { reason, exitCode }) => {
    closePopouts();
    console.warn(`the page ended: ${reason} (${exitCode})`);
    if (!["crashed", "oom", "killed", "abnormal-exit"].includes(reason)) return;
    const now = Date.now();
    recoveries = recoveries.filter((at) => now - at < RECOVERY_WINDOW_MS);
    // A page that keeps dying comes back more slowly, and never stays blank.
    const oldest =
      recoveries.length >= RECOVERY_ATTEMPTS
        ? recoveries[recoveries.length - RECOVERY_ATTEMPTS]
        : undefined;
    const delay =
      oldest === undefined
        ? RECOVERY_DELAY_MS
        : Math.max(RECOVERY_DELAY_MS, oldest + RECOVERY_WINDOW_MS - now);
    recoveries.push(now + delay);
    setTimeout(() => {
      if (!window.isDestroyed()) contents.reload();
    }, delay);
  });

  // ---- showing it ----

  let ready = false;
  const show = () => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    if (!window.isVisible()) window.show();
    if (MAC) Electron.app.focus({ steal: true });
    window.focus();
  };
  const firstShow = () => {
    if (ready || window.isDestroyed()) return;
    ready = true;
    contents.setBackgroundThrottling(true);
    if (saved.maximized) window.maximize();
    show();
  };
  window.once("ready-to-show", firstShow);
  if (process.platform === "linux") contents.once("did-finish-load", firstShow);

  window.on("closed", () => {
    closePopouts();
    hooks.onClosed();
  });

  return {
    window,
    zoom,
    allowPopout: (frameName) => void allowed.add(frameName),
    popout: (frameName) => popouts.get(frameName),
    syncAppearance: () => {
      for (const each of [window, ...popouts.values()]) {
        if (each.isDestroyed()) continue;
        each.setBackgroundColor(background());
        if (!MAC) each.setTitleBarOverlay(titleBarOverlay());
      }
    },
    reveal: () => {
      if (ready) show();
    },
  };
}
