import * as FS from "node:fs";
import * as OS from "node:os";
import * as Path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import {
  defaultHome,
  findInstall,
  homeUsedBefore,
  hubEnvironment,
  lockPort,
  readPairingLink,
  readSaved,
  writeSaved,
} from "./hub.ts";

let dir: string;
const put = (path: string, text = "x") => {
  const full = Path.join(dir, path);
  FS.mkdirSync(Path.dirname(full), { recursive: true });
  FS.writeFileSync(full, text);
  return full;
};

beforeEach(() => {
  dir = FS.mkdtempSync(Path.join(OS.tmpdir(), "bp-desktop-"));
  process.env.BACKPLANE_GPUI_CONFIG = Path.join(dir, "config");
});
afterEach(() => {
  delete process.env.BACKPLANE_GPUI_CONFIG;
  FS.rmSync(dir, { recursive: true, force: true });
});

describe("the saved choice", () => {
  it("reads back, keeps what it does not know, and a damaged file is none", () => {
    expect(readSaved()).toEqual({});
    put("config/launch.json", '{"home":"/a","token_file":"/t"}');
    expect(readSaved()).toEqual({ home: "/a" });
    writeSaved({ url: "http://desk:3800" });
    expect(readSaved()).toEqual({ url: "http://desk:3800" });
    expect(FS.readFileSync(Path.join(dir, "config/launch.json"), "utf8")).toContain("/t");
    put("config/launch.json", "{");
    expect(readSaved()).toEqual({});
  });

  it("gives each system its own default home", () => {
    expect(defaultHome("linux", "/home/a")).toBe("/home/a/.backplane/hub");
    expect(defaultHome("darwin", "/Users/a")).toBe(
      "/Users/a/Library/Application Support/Backplane/hub",
    );
    expect(defaultHome("win32", "C:\\Users\\a")).toBe(
      "C:\\Users\\a\\AppData\\Roaming\\Backplane\\hub",
    );
  });
});

it("reads the port the lock names", () => {
  expect(lockPort("1234 3801 flock\n")).toBe(3801);
  expect(lockPort("1234 x flock")).toBeNull();
  expect(lockPort("")).toBeNull();
  expect(lockPort(undefined)).toBeNull();
});

it("finds the home used before only when that one has data and this one has none", () => {
  const before = Path.join(dir, "old");
  const home = Path.join(dir, "new");
  const hubs = { hubs: [{ key: "local", token_file: Path.join(before, "token") }] };
  expect(homeUsedBefore(home, hubs)).toBeNull();
  put("old/events.jsonl");
  expect(homeUsedBefore(home, hubs)).toBe(before);
  expect(homeUsedBefore(before, hubs)).toBeNull();
  expect(homeUsedBefore(home, {})).toBeNull();
});

it("finds the install above a build, named inside the app, or in its usual place", () => {
  const exe = process.platform === "win32" ? ".exe" : "";
  const prefix = Path.join(dir, "prefix");
  const inside = Path.join(prefix, "builds/v1/Backplane.app/Contents/MacOS");
  expect(findInstall(inside, undefined, "/none")).toBeNull();
  put("prefix/CURRENT", "v1\n");
  expect(findInstall(inside, undefined, "/none")).toBeNull();
  const guard = put(`prefix/backplane${exe}`);
  const found = { guard, prefix };
  expect(findInstall(inside, undefined, "/none")).toEqual(found);
  expect(findInstall("/Applications/Backplane.app", prefix, "/none")).toEqual(found);
  expect(findInstall("/Applications/Backplane.app", undefined, prefix)).toEqual(found);
  expect(findInstall("/src/target/debug", undefined, "/none")).toBeNull();
});

it("gives the hub nothing of Electron's", () => {
  expect(
    hubEnvironment({ PATH: "/bin", ELECTRON_RUN_AS_NODE: "1", CFProcessPath: "/x", HOME: "/h" }),
  ).toEqual({ PATH: "/bin", HOME: "/h" });
});

describe("readPairingLink", () => {
  const invite = "0123456789abcdef0123456789abcdef";
  it("reads an address, a link, and the app's own link", () => {
    expect(readPairingLink("desk.ts.net:3800/")).toEqual({
      origin: "http://desk.ts.net:3800",
      page: null,
    });
    const page = `http://desk:3800/pair#invite=${invite}`;
    expect(readPairingLink(` ${page} `)).toEqual({ origin: "http://desk:3800", page });
    expect(readPairingLink(`backplane://pair?url=${encodeURIComponent(page)}`)).toEqual({
      origin: "http://desk:3800",
      page,
    });
  });
  it("takes nothing that is not a hub's", () => {
    for (const bad of ["", "  ", "ftp://x", "http://me:pw@desk", "two words", "backplane://pair"]) {
      expect(readPairingLink(bad)).toBeNull();
    }
  });
});
