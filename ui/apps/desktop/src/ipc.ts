/** What the page may ask of this computer. Only the main window's own page, from its hub, may. */
import * as FS from "node:fs/promises";
import * as OS from "node:os";
import * as Path from "node:path";

import type { ContextMenuItem, DesktopMediaRead, PickedThemeFile } from "@t3tools/contracts";
import * as Electron from "electron";

import * as Channels from "./channels.ts";
import { originOf } from "./external.ts";
import { applyLanguage } from "./i18n/messages.ts";
import { showPageMenu } from "./menu.ts";
import {
  isTheme,
  readClientSettings,
  savedLanguage,
  writeClientSettings,
  writeWindowState,
} from "./saved.ts";
import { type MainWindow, openExternal } from "./window.ts";

const MEDIA_MAX_BYTES = 256 * 1024 * 1024;
const THEME_MAX_BYTES = 256 * 1024;

export interface PageHooks {
  readonly main: () => MainWindow | null;
  readonly hubOrigin: () => string | null;
  /** The page can hear links now. */
  readonly linksReady: () => void;
  readonly hubQuit: () => void;
}

type Asked = Electron.IpcMainInvokeEvent | Electron.IpcMainEvent;

export function installPageIpc(hooks: PageHooks): void {
  /** The window, when the caller is its own page from the hub it is on. */
  const asker = (event: Asked): MainWindow | null => {
    const main = hooks.main();
    if (!main || main.window.isDestroyed()) return null;
    const { mainFrame } = main.window.webContents;
    const origin = hooks.hubOrigin();
    return event.senderFrame === mainFrame && origin !== null && originOf(mainFrame.url) === origin
      ? main
      : null;
  };
  const handle = <T>(
    channel: string,
    answer: (main: MainWindow, ...args: unknown[]) => T | Promise<T>,
  ) =>
    Electron.ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const main = asker(event);
      return main ? answer(main, ...args) : null;
    });
  /** A path only means something to a hub on this computer. */
  const hubIsHere = () => {
    const host = URL.parse(hooks.hubOrigin() ?? "")?.hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
  };

  // Every page asks this before it is known to be a hub's, and it tells nothing private.
  Electron.ipcMain.on(Channels.GET_LANGUAGES, (event) => {
    event.returnValue = {
      locale: Electron.app.getSystemLocale() || null,
      languages: Electron.app.getPreferredSystemLanguages(),
    };
  });
  Electron.ipcMain.on(Channels.GET_FULLSCREEN, (event) => {
    event.returnValue = asker(event)?.window.isFullScreen() ?? false;
  });

  handle(Channels.LINKS_READY, () => hooks.linksReady());
  handle(Channels.REVEAL_WINDOW, (main) => main.reveal());
  handle(Channels.QUIT_WITH_HUB, hooks.hubQuit);
  handle(Channels.ALLOW_THREAD_POPOUT, (main, name) => {
    if (typeof name === "string" && name !== "") main.allowPopout(name);
  });
  handle(Channels.REVEAL_THREAD_POPOUT, (main, name) => {
    const popout = typeof name === "string" ? main.popout(name) : undefined;
    if (!popout) return;
    if (popout.isMinimized()) popout.restore();
    popout.show();
    popout.focus();
  });

  handle(Channels.GET_CLIENT_SETTINGS, () => readClientSettings());
  handle(Channels.SET_CLIENT_SETTINGS, async (_main, settings) => {
    if (typeof settings !== "object" || settings === null) return;
    const before = savedLanguage();
    writeClientSettings(settings);
    if (savedLanguage() !== before) await applyLanguage(savedLanguage());
  });
  handle(Channels.SET_THEME, (_main, theme) => {
    if (!isTheme(theme)) return;
    Electron.nativeTheme.themeSource = theme;
    writeWindowState({ theme });
  });

  handle(Channels.PICK_FOLDER, async ({ window }, options) => {
    if (!hubIsHere()) return null;
    const { initialPath } = (options ?? {}) as { readonly initialPath?: unknown };
    const { filePaths } = await Electron.dialog.showOpenDialog(window, {
      properties: ["openDirectory", "createDirectory"],
      ...(typeof initialPath === "string" && initialPath
        ? { defaultPath: initialPath.replace(/^~(?=$|[\\/])/u, OS.homedir()) }
        : {}),
    });
    return filePaths[0] ?? null;
  });
  handle(Channels.PICK_THEME_FILES, async ({ window }) => {
    const extensions = Path.join(OS.homedir(), ".vscode", "extensions");
    const has = await FS.stat(extensions).catch(() => null);
    const { filePaths } = await Electron.dialog.showOpenDialog(window, {
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "JSON", extensions: ["json"] }],
      ...(has ? { defaultPath: extensions } : {}),
    });
    if (filePaths.length === 0) return null;
    return Promise.all(filePaths.map(readThemeFile));
  });
  handle(Channels.START_FILE_DRAG, async ({ window }, path) => {
    if (process.platform === "linux" || !hubIsHere()) return false;
    if (typeof path !== "string" || !Path.isAbsolute(path)) return false;
    try {
      await FS.access(path);
      const icon = await Electron.app.getFileIcon(path, { size: "normal" });
      window.webContents.startDrag({ file: path, icon });
      return true;
    } catch {
      return false;
    }
  });

  handle(Channels.CONTEXT_MENU, ({ window }, items, position, source) =>
    Array.isArray(items)
      ? showPageMenu(
          window,
          items as ContextMenuItem[],
          position as { x: number; y: number } | undefined,
          source === "keyboard" || source === "mouse" ? source : undefined,
        )
      : null,
  );
  handle(Channels.OPEN_EXTERNAL, (_main, url) => openExternal(url));
  handle(Channels.READ_MEDIA, ({ window }, url) =>
    typeof url === "string" && originOf(url) !== null
      ? readMedia(window.webContents.session, url).catch(() => null)
      : null,
  );
  handle(Channels.WRITE_CLIPBOARD_PNG, (_main, png) => {
    if (!(png instanceof Uint8Array)) return;
    return Electron.clipboard.write([
      new Electron.ClipboardItem({
        "image/png": new Blob([Uint8Array.from(png)], { type: "image/png" }),
      }),
    ]);
  });
  handle(Channels.PASTE_AS_TEXT, (main, name) => {
    // The page got one window ready for this paste; the keyboard may have moved since.
    const target = typeof name === "string" ? main.popout(name) : main.window;
    const focused = Electron.webContents.getFocusedWebContents();
    if (focused && target && Electron.BrowserWindow.fromWebContents(focused) === target) {
      focused.paste();
    }
  });

  let ownsFullscreen = false;
  let leaving = false;
  handle(Channels.HTML_FULLSCREEN, ({ window }, fullscreen) => {
    if (fullscreen === true) {
      // macOS says full screen until its way out ends, and Electron queues going back in.
      if (ownsFullscreen || (window.isFullScreen() && !leaving)) return;
      ownsFullscreen = true;
      window.setFullScreen(true);
    } else if (ownsFullscreen) {
      ownsFullscreen = false;
      leaving = window.isFullScreen();
      window.once("leave-full-screen", () => (leaving = false));
      window.setFullScreen(false);
    }
  });

  // ---- the badge, until the person looks at the app ----

  const clearBadge = () => {
    if (process.platform === "win32") hooks.main()?.window.setOverlayIcon(null, "");
    else Electron.app.setBadgeCount(0);
    const main = hooks.main();
    if (main && !main.window.isDestroyed()) {
      main.window.webContents.send(Channels.NOTIFICATION_BADGE);
    }
  };
  let badged = false;
  handle(Channels.NOTIFICATION_BADGE, ({ window }, badge) => {
    const { count, image } = (badge ?? {}) as {
      readonly count?: unknown;
      readonly image?: unknown;
    };
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return;
    badged = count > 0;
    if (process.platform !== "win32") {
      Electron.app.setBadgeCount(count);
      return;
    }
    const icon =
      badged && typeof image === "string" ? Electron.nativeImage.createFromDataURL(image) : null;
    window.setOverlayIcon(icon?.isEmpty() ? null : icon, badged ? String(count) : "");
  });
  Electron.app.on("browser-window-focus", () => {
    if (!badged) return;
    badged = false;
    clearBadge();
  });
  Electron.app.on("before-quit", () => {
    if (badged && process.platform !== "win32") Electron.app.setBadgeCount(0);
  });
}

async function readThemeFile(path: string): Promise<PickedThemeFile> {
  const name = Path.basename(path);
  try {
    const { size } = await FS.stat(path);
    return { name, size, text: size > THEME_MAX_BYTES ? "" : await FS.readFile(path, "utf8") };
  } catch {
    return { name, size: 0, text: "" };
  }
}

async function readMedia(session: Electron.Session, url: string): Promise<DesktopMediaRead> {
  const abort = new AbortController();
  // With the session's cookies, as an <img> would send.
  const response = await session.fetch(url, { credentials: "include", signal: abort.signal });
  const mimeType = response.headers.get("content-type") ?? "";
  if (!response.ok || !response.body) {
    abort.abort();
    return { status: response.status, mimeType, data: new Uint8Array() };
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  // All of it crosses to the page at once, so stop before it could use up this process's memory.
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MEDIA_MAX_BYTES) {
      abort.abort();
      return { status: 413, mimeType, data: new Uint8Array() };
    }
    chunks.push(chunk);
  }
  return { status: response.status, mimeType, data: new Uint8Array(Buffer.concat(chunks, size)) };
}
