/**
 * Puts the desktop app into a release folder, beside the hub it opens:
 *   node scripts/package.mjs DIR VERSION [PLATFORM ARCH]
 *
 *   macOS    DIR/desktop/Backplane.app   and DIR/backplane-gpui, which runs it
 *   Linux    DIR/desktop/backplane-app   and DIR/backplane-gpui, which runs it
 *   Windows  DIR/backplane-gpui.exe      and Electron's files around it
 *
 * `backplane-gpui` is the name the guard, the tray, the installers and every installed launcher
 * run. MACOS_SIGN_IDENTITY signs with that Developer ID; without it the app is signed ad hoc.
 */
import * as ChildProcess from "node:child_process";
import * as FS from "node:fs";
import * as OS from "node:os";
import * as Path from "node:path";

import { packager } from "@electron/packager";

const desktop = Path.join(import.meta.dirname, "..");
const repo = Path.join(desktop, "../../..");
const icons = Path.join(repo, "assets/icon");
const [out, tag, platform = process.platform, arch = process.arch] = process.argv.slice(2);
if (!out || !tag) throw new Error("usage: package.mjs DIR VERSION [PLATFORM ARCH]");
const version = tag.replace(/^v/u, "");
const mac = platform === "darwin";
const windows = platform === "win32";
const run = (program, ...args) =>
  ChildProcess.execFileSync(program, args, { stdio: ["ignore", "ignore", "inherit"] });

const work = FS.mkdtempSync(Path.join(OS.tmpdir(), "backplane-desktop-"));
try {
  // Everything is bundled, so the app is its built files and a package.json, with no node_modules.
  const app = Path.join(work, "app");
  FS.mkdirSync(app);
  for (const file of ["main.cjs", "preload.cjs", "start.html"]) {
    FS.copyFileSync(Path.join(desktop, "dist-electron", file), Path.join(app, file));
  }
  const manifest = {
    name: "backplane",
    productName: "Backplane",
    version,
    main: "main.cjs",
    // The launcher install.sh writes, which gives the window its icon on Linux.
    desktopName: "backplane.desktop",
  };
  FS.writeFileSync(Path.join(app, "package.json"), JSON.stringify(manifest));

  const { devDependencies } = JSON.parse(
    FS.readFileSync(Path.join(desktop, "package.json"), "utf8"),
  );
  const [built] = await packager({
    dir: app,
    out: Path.join(work, "out"),
    platform,
    arch,
    asar: true,
    prune: false,
    quiet: true,
    electronVersion: devDependencies.electron,
    name: "Backplane",
    executableName: mac ? "Backplane" : windows ? "backplane-gpui" : "backplane-app",
    appVersion: version.split("-")[0],
    buildVersion: version,
    appCopyright: "Backplane",
    ...(mac ? await macOptions() : {}),
    ...(windows
      ? {
          icon: Path.join(icons, "backplane.ico"),
          win32metadata: {
            CompanyName: "Backplane",
            FileDescription: "Backplane",
            ProductName: "Backplane",
            OriginalFilename: "backplane-gpui.exe",
          },
          extraResource: [windowIcon("backplane.ico", "icon.ico")],
        }
      : {}),
    ...(platform === "linux"
      ? { extraResource: [windowIcon("backplane-desktop-512.png", "icon.png")] }
      : {}),
  });

  FS.mkdirSync(out, { recursive: true });
  if (windows) {
    FS.cpSync(built, out, { recursive: true });
  } else {
    const to = Path.join(out, "desktop");
    FS.rmSync(to, { recursive: true, force: true });
    if (mac) {
      const bundle = Path.join(built, "Backplane.app");
      if (!process.env.MACOS_SIGN_IDENTITY) run("codesign", "--force", "--deep", "-s", "-", bundle);
      run("codesign", "--verify", "--deep", "--strict", bundle);
      FS.mkdirSync(to);
      // ditto keeps the frameworks' links and signatures as they are.
      run("ditto", bundle, Path.join(to, "Backplane.app"));
    } else {
      FS.cpSync(built, to, { recursive: true, verbatimSymlinks: true });
    }
    const program = mac ? "Backplane.app/Contents/MacOS/Backplane" : "backplane-app";
    FS.writeFileSync(Path.join(out, "backplane-gpui"), launcher(program), { mode: 0o755 });
  }
} finally {
  FS.rmSync(work, { recursive: true, force: true });
}

function launcher(program) {
  // Chromium's sandbox needs user namespaces or a setuid helper. An archive a person unpacks has no
  // setuid helper, and some systems (Ubuntu 24.04) refuse the namespaces; the app would not start.
  const sandbox = mac
    ? ""
    : 'unshare --user --map-root-user true 2>/dev/null || set -- --no-sandbox "$@"\n';
  return `#!/bin/sh
# The desktop app of this build, under the name the guard and the launchers run.
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1
# Backplane.app's launcher names itself here for a program outside an app; this one is inside its own.
unset CFProcessPath
${sandbox}exec "$here/desktop/${program}" "$@"
`;
}

/** Where window.ts looks for it: in the app's resources. */
function windowIcon(from, name) {
  FS.copyFileSync(Path.join(icons, from), Path.join(work, name));
  return Path.join(work, name);
}

async function macOptions() {
  const opens = (what) => `Backplane opens your projects ${what}.`;
  const identity = process.env.MACOS_SIGN_IDENTITY;
  return {
    icon: macIcon(),
    appBundleId: process.env.BACKPLANE_BUNDLE_ID || "works.backplane.gpui",
    helperBundleId: "works.backplane.gpui.helper",
    appCategoryType: "public.app-category.developer-tools",
    protocols: [{ name: "Pairing", schemes: ["backplane"] }],
    extendInfo: {
      NSDocumentsFolderUsageDescription: opens("in your Documents folder"),
      NSDesktopFolderUsageDescription: opens("on your Desktop"),
      NSDownloadsFolderUsageDescription:
        "Backplane opens your projects and the files you download in your Downloads folder.",
      NSRemovableVolumesUsageDescription: opens("on removable drives"),
      NSNetworkVolumesUsageDescription: opens("on network drives"),
      NSMicrophoneUsageDescription: "Backplane listens to your voice when you dictate a message.",
    },
    ...(identity
      ? {
          osxSign: {
            identity,
            ...(process.env.MACOS_SIGN_KEYCHAIN
              ? { keychain: process.env.MACOS_SIGN_KEYCHAIN }
              : {}),
            optionsForFile: () => ({
              hardenedRuntime: true,
              entitlements: Path.join(repo, "deploy/mac/entitlements.plist"),
            }),
          },
        }
      : {}),
  };
}

function macIcon() {
  const source = Path.join(icons, "backplane-desktop-512.png");
  const set = Path.join(work, "Backplane.iconset");
  FS.mkdirSync(set);
  const draw = (size, name) =>
    run("sips", "-z", `${size}`, `${size}`, source, "--out", Path.join(set, name));
  for (const size of [16, 32, 128, 256, 512]) {
    draw(size, `icon_${size}x${size}.png`);
    draw(size * 2, `icon_${size}x${size}@2x.png`);
  }
  const icns = Path.join(work, "Backplane.icns");
  run("iconutil", "-c", "icns", set, "-o", icns);
  return icns;
}
