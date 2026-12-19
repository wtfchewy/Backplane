import type { DesktopBridge, QuitShortcutHintEvent } from "@t3tools/contracts";
import { contextBridge, ipcRenderer, webFrame, webUtils } from "electron";

import * as Channels from "./channels.ts";
import { startPage } from "./start.ts";

if (process.platform === "darwin") {
  // The window's own buttons ignore the page's zoom; the room kept for them must too.
  const keepRoomForButtons = () => {
    document.documentElement.style.setProperty(
      "--desktop-window-controls-inset",
      `${90 / webFrame.getZoomFactor()}px`,
    );
  };
  window.addEventListener("DOMContentLoaded", keepRoomForButtons, { once: true });
  window.addEventListener("resize", keepRoomForButtons);
}

const listen =
  <A extends unknown[]>(channel: string, heard: (...args: unknown[]) => A | null) =>
  (listener: (...args: A) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => {
      const values = heard(...args);
      if (values) listener(...values);
    };
    ipcRenderer.on(channel, handler);
    return () => void ipcRenderer.removeListener(channel, handler);
  };
const anything = (): [] => [];
const text = (value: unknown): [string] | null => (typeof value === "string" ? [value] : null);

function quitHint(value: unknown): [QuitShortcutHintEvent] | null {
  const { state, mode } = (value ?? {}) as { readonly state?: unknown; readonly mode?: unknown };
  if (state === "up") return [{ state }];
  return state === "down" && (mode === "hold" || mode === "double-click")
    ? [{ state, mode }]
    : null;
}

const { locale, languages } = ipcRenderer.sendSync(Channels.GET_LANGUAGES) as {
  readonly locale: string | null;
  readonly languages: readonly string[];
};
const onOpenLink = listen(Channels.OPEN_LINK, text);

const bridge: DesktopBridge = {
  getPathForFile: (file) => webUtils.getPathForFile(file),
  getClientPlatform: () => process.platform,
  setNotificationBadge: (badge) => ipcRenderer.invoke(Channels.NOTIFICATION_BADGE, badge),
  onNotificationBadgeClear: listen(Channels.NOTIFICATION_BADGE, anything),
  onSystemResume: listen(Channels.SYSTEM_RESUME, anything),
  onTrackpadScrollBegin: listen(Channels.TRACKPAD_SCROLL_BEGIN, anything),
  onTrackpadScrollEnd: listen(Channels.TRACKPAD_SCROLL_END, anything),
  revealWindow: () => ipcRenderer.invoke(Channels.REVEAL_WINDOW),
  quitWithHub: () => ipcRenderer.invoke(Channels.QUIT_WITH_HUB),
  allowThreadPopout: (name) => ipcRenderer.invoke(Channels.ALLOW_THREAD_POPOUT, name),
  revealThreadPopout: (name) => ipcRenderer.invoke(Channels.REVEAL_THREAD_POPOUT, name),
  getSystemLocale: () => locale,
  getPreferredSystemLanguages: () => languages,
  getClientSettings: () => ipcRenderer.invoke(Channels.GET_CLIENT_SETTINGS),
  setClientSettings: (settings) => ipcRenderer.invoke(Channels.SET_CLIENT_SETTINGS, settings),
  pickFolder: (options) => ipcRenderer.invoke(Channels.PICK_FOLDER, options),
  pickThemeFiles: () => ipcRenderer.invoke(Channels.PICK_THEME_FILES),
  setTheme: (theme) => ipcRenderer.invoke(Channels.SET_THEME, theme),
  showContextMenu: (items, position, source) =>
    ipcRenderer.invoke(Channels.CONTEXT_MENU, items, position, source),
  startFileDrag: (path) => ipcRenderer.invoke(Channels.START_FILE_DRAG, path),
  openExternal: (url) => ipcRenderer.invoke(Channels.OPEN_EXTERNAL, url),
  readMedia: (url) => ipcRenderer.invoke(Channels.READ_MEDIA, url),
  writeClipboardPng: (png) => ipcRenderer.invoke(Channels.WRITE_CLIPBOARD_PNG, png),
  pasteAsText: (popout) => ipcRenderer.invoke(Channels.PASTE_AS_TEXT, popout),
  onMenuAction: listen(Channels.MENU_ACTION, text),
  onOpenLink: (listener) => {
    const stop = onOpenLink(listener);
    // A link that came before the page was up waits for this.
    void ipcRenderer.invoke(Channels.LINKS_READY);
    return stop;
  },
  onQuitShortcut: listen(Channels.QUIT_SHORTCUT, quitHint),
  getWindowFullscreenState: () => ipcRenderer.sendSync(Channels.GET_FULLSCREEN) === true,
  onWindowFullscreenStateChange: (listener, popout) =>
    listen(Channels.FULLSCREEN, (fullscreen, name): [boolean] | null =>
      typeof fullscreen === "boolean" && name === popout ? [fullscreen] : null,
    )(listener),
  getWindowZoomFactor: () => webFrame.getZoomFactor(),
};

switch (location.protocol) {
  case "file:":
    startPage();
    break;
  case "http:":
  case "https:": {
    const syncFullscreen = () =>
      void ipcRenderer.invoke(Channels.HTML_FULLSCREEN, document.fullscreenElement !== null);
    // A page that ends never reports leaving full screen, so each one says where it starts.
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    contextBridge.exposeInMainWorld("desktopBridge", bridge);
    break;
  }
  // A pop-out is empty: the page that opened it draws it, with its own bridge.
}
