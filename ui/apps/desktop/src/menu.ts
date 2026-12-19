/** The application menu, and the menus the page asks for. */
import type { ContextMenuItem, ContextMenuSource } from "@t3tools/contracts";
import * as Electron from "electron";
import { msg } from "gt-i18n";

import { m } from "./i18n/messages.ts";
import type { Zoom } from "./window.ts";

const MAC = process.platform === "darwin";

export interface MenuHooks {
  readonly action: (name: string) => void;
  readonly zoom: (direction: Zoom) => void;
  readonly reload: (force: boolean) => void;
  readonly toggleDevTools: () => void;
  readonly connectElsewhere: () => void;
  /** Null when the window is already on this computer's hub. */
  readonly useThisComputer: (() => void) | null;
}

export function setApplicationMenu(hooks: MenuHooks): void {
  const name = Electron.app.getName();
  const separator = { type: "separator" } as const;
  const settings: Electron.MenuItemConstructorOptions = {
    label: m(msg("Settings...")),
    accelerator: "CmdOrCtrl+,",
    click: () => hooks.action("open-settings"),
  };
  const zoom = (
    label: string,
    accelerator: string,
    direction: Zoom,
    visible = true,
  ): Electron.MenuItemConstructorOptions => ({
    label,
    accelerator,
    visible,
    click: () => hooks.zoom(direction),
  });
  const zoomIn = m(msg("Zoom In"));
  const zoomOut = m(msg("Zoom Out"));
  const actualSize = m(msg("Actual Size"));

  const app: Electron.MenuItemConstructorOptions = {
    label: name,
    submenu: [
      { role: "about", label: m(msg`About ${{ appName: name }}`) },
      separator,
      settings,
      separator,
      { role: "services", label: m(msg({ context: "macOS app menu item" })`Services`) },
      separator,
      { role: "hide", label: m(msg`Hide ${{ appName: name }}`) },
      { role: "hideOthers", label: m(msg("Hide Others")) },
      {
        role: "unhide",
        label: m(msg({ context: "macOS app menu item, shows hidden apps" })`Show All`),
      },
      separator,
      { role: "quit", label: m(msg`Quit ${{ appName: name }}`) },
    ],
  };
  const file: Electron.MenuItemConstructorOptions = {
    label: m(msg({ context: "menu bar title" })`File`),
    submenu: [
      ...(MAC ? [] : [settings, separator]),
      { label: m(msg("Connect to Another Computer…")), click: hooks.connectElsewhere },
      ...(hooks.useThisComputer
        ? [{ label: m(msg("Use This Computer")), click: hooks.useThisComputer }]
        : []),
      separator,
      {
        label: m(msg("Close Developer Tools")),
        accelerator: "CmdOrCtrl+W",
        visible: false,
        click: () =>
          Electron.webContents
            .getAllWebContents()
            .find((contents) => !contents.isDestroyed() && contents.isDevToolsFocused())
            ?.closeDevTools(),
      },
      // Cmd/Ctrl+W belongs to the page's tabs; it must never close the window.
      MAC
        ? { label: m(msg("Close Window")), click: (_item, window) => window?.close() }
        : {
            role: "quit",
            label:
              process.platform === "win32"
                ? m(msg({ context: "File menu item, quits the app" })`Exit`)
                : m(msg("Quit")),
          },
    ],
  };
  const edit: Electron.MenuItemConstructorOptions = {
    label: m(msg({ context: "menu bar title" })`Edit`),
    submenu: [
      { role: "undo", label: m(msg({ context: "Edit menu item" })`Undo`) },
      { role: "redo", label: m(msg({ context: "Edit menu item" })`Redo`) },
      separator,
      { role: "cut", label: m(msg({ context: "Edit menu item" })`Cut`) },
      { role: "copy", label: m(msg({ context: "Edit menu item" })`Copy`) },
      { role: "paste", label: m(msg({ context: "Edit menu item" })`Paste`) },
      {
        label: m(msg("Paste as Text")),
        accelerator: "CmdOrCtrl+Shift+V",
        click: (_item, _window, event) => {
          if (event.triggeredByAccelerator !== true) return hooks.action("paste-as-text");
          // Chromium pastes this chord itself, except on macOS. There it must happen at once:
          // by way of the page it can land after a terminal's own read of the clipboard.
          if (MAC) Electron.webContents.getFocusedWebContents()?.pasteAndMatchStyle();
        },
      },
      { role: "delete", label: m(msg({ context: "Edit menu item" })`Delete`) },
      separator,
      { role: "selectAll", label: m(msg({ context: "Edit menu item" })`Select All`) },
      ...(MAC
        ? [
            separator,
            {
              label: m(msg({ context: "menu, text-to-speech" })`Speech`),
              submenu: [
                { role: "startSpeaking" as const, label: m(msg("Start Speaking")) },
                { role: "stopSpeaking" as const, label: m(msg("Stop Speaking")) },
              ],
            },
          ]
        : []),
    ],
  };
  const view: Electron.MenuItemConstructorOptions = {
    label: m(msg({ context: "menu bar title" })`View`),
    submenu: [
      { label: m(msg("Reload")), accelerator: "CmdOrCtrl+R", click: () => hooks.reload(false) },
      {
        label: m(msg("Force Reload")),
        accelerator: "Shift+CmdOrCtrl+R",
        click: () => hooks.reload(true),
      },
      {
        label: m(msg("Toggle Developer Tools")),
        accelerator: MAC ? "Alt+Command+I" : "Ctrl+Shift+I",
        click: hooks.toggleDevTools,
      },
      separator,
      zoom(actualSize, "CmdOrCtrl+0", "reset"),
      zoom(zoomIn, "CmdOrCtrl+=", "in"),
      zoom(zoomIn, "CmdOrCtrl+Plus", "in", false),
      ...(MAC ? [zoom(zoomIn, "CmdOrCtrl+Shift+=", "in", false)] : []),
      zoom(zoomOut, "CmdOrCtrl+-", "out"),
      // Keypad codes do not match number-row accelerators.
      zoom(actualSize, "CmdOrCtrl+num0", "reset", false),
      zoom(zoomIn, "CmdOrCtrl+numadd", "in", false),
      zoom(zoomOut, "CmdOrCtrl+numsub", "out", false),
      separator,
      { role: "togglefullscreen", label: m(msg("Toggle Full Screen")) },
    ],
  };
  const windowMenu: Electron.MenuItemConstructorOptions = {
    // Electron's own Window submenu adds a Ctrl+W close role off macOS.
    role: "windowMenu",
    label: m(msg({ context: "menu bar title" })`Window`),
    submenu: [
      { role: "minimize", label: m(msg({ context: "Window menu item" })`Minimize`) },
      { role: "zoom", label: m(msg({ context: "Window menu item, resizes the window" })`Zoom`) },
      ...(MAC ? [separator, { role: "front" as const, label: m(msg("Bring All to Front")) }] : []),
    ],
  };
  Electron.Menu.setApplicationMenu(
    Electron.Menu.buildFromTemplate([...(MAC ? [app] : []), file, edit, view, windowMenu]),
  );
}

// ---- a menu the page asks for ----

let trash: Electron.NativeImage | null | undefined;
function trashIcon(): Electron.NativeImage | null {
  if (trash === undefined) {
    const icon = MAC
      ? Electron.nativeImage.createFromNamedImage("trash").resize({ width: 12, height: 12 })
      : Electron.nativeImage.createEmpty();
    icon.setTemplateImage(true);
    trash = icon.isEmpty() ? null : icon;
  }
  return trash;
}

// The page's icons are 32px PNGs; at 2x they are 16pt and sharp on a dense screen.
function itemIcon(dataUrl: string): Electron.NativeImage | null {
  const image = Electron.nativeImage.createEmpty();
  try {
    image.addRepresentation({ scaleFactor: 2, dataURL: dataUrl });
  } catch {
    return null;
  }
  return image.isEmpty() ? null : image;
}

export function pageMenuTemplate(
  items: readonly ContextMenuItem[],
  choose: (id: string) => void,
): Electron.MenuItemConstructorOptions[] {
  const template: Electron.MenuItemConstructorOptions[] = [];
  let separated = false;
  const separate = () => {
    if (template.length > 0 && template.at(-1)?.type !== "separator") {
      template.push({ type: "separator" });
    }
  };
  for (const item of items) {
    // A native menu has no place for the headers the page's own menu draws.
    if (typeof item?.id !== "string" || typeof item.label !== "string" || item.header) continue;
    if (item.separatorBefore || (item.destructive && !separated)) {
      separate();
      separated = true;
    }
    const submenu = item.children?.length ? pageMenuTemplate(item.children, choose) : undefined;
    const icon =
      item.destructive && !submenu
        ? trashIcon()
        : item.iconImage === undefined
          ? null
          : itemIcon(item.iconImage);
    const label = item.detail ? `${item.label} (${item.detail})` : item.label;
    template.push({
      // Electron reads a single & as a mnemonic marker and drops it.
      label: label.replaceAll("&", "&&"),
      enabled: !item.disabled,
      ...(typeof item.checked === "boolean" ? { type: "checkbox", checked: item.checked } : {}),
      ...(submenu ? { submenu } : { click: () => choose(item.id) }),
      ...(icon ? { icon } : {}),
    });
  }
  return template;
}

export function showPageMenu(
  window: Electron.BrowserWindow,
  items: readonly ContextMenuItem[],
  position: { readonly x: number; readonly y: number } | undefined,
  source: ContextMenuSource | undefined,
): Promise<string | null> {
  return new Promise((resolve) => {
    const template = pageMenuTemplate(items, resolve);
    if (template.length === 0) return resolve(null);
    // The menu takes window points; the page's own depend on its zoom.
    const zoom = window.webContents.getZoomFactor();
    const at =
      position && [position.x, position.y].every((value) => Number.isFinite(value) && value >= 0)
        ? { x: Math.floor(position.x * zoom), y: Math.floor(position.y * zoom) }
        : {};
    Electron.Menu.buildFromTemplate(template).popup({
      window,
      ...at,
      ...(source === undefined ? {} : { sourceType: source }),
      callback: () => resolve(null),
    });
  });
}
