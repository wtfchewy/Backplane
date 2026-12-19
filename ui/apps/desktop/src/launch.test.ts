import { describe, expect, it } from "vite-plus/test";

import { externalUrl, mailtoAddress, webUrl } from "./external.ts";
import { hubLink, isPairingLink, readLaunch } from "./launch.ts";

describe("what a launch asks for", () => {
  it("reads the tray's arguments, with and without an equals sign", () => {
    const args = ["--url", "http://127.0.0.1:3800", "--token-file", "/h/hub/token"];
    expect(readLaunch([...args, "--open-thread", "t1-2"])).toEqual({
      home: "/h/hub",
      link: "backplane://thread/t1-2",
    });
    expect(readLaunch(["--open-settings", "--token-file=/h/hub/token"])).toEqual({
      home: "/h/hub",
      link: "backplane://settings/general",
    });
  });

  it("takes no home from a file that is not a home's token", () => {
    expect(readLaunch(["--token-file", "token"])).toEqual({});
    expect(readLaunch(["--token-file", "/h/secret.txt"])).toEqual({});
  });

  it("reads a link under each of its names, and nothing else", () => {
    expect(readLaunch([".", "bpgpui://thread/t1"])).toEqual({ link: "backplane://thread/t1" });
    expect(hubLink("https://example.com")).toBeNull();
    expect(hubLink("backplane://")).toBeNull();
    expect(isPairingLink("backplane://pair?url=x")).toBe(true);
    expect(isPairingLink("backplane://pairing")).toBe(false);
  });
});

describe("links that leave the app", () => {
  it("opens web pages and editors, and refuses every other program", () => {
    expect(externalUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(externalUrl("vscode://vscode-remote/ssh-remote+desk/home/a")).not.toBeNull();
    expect(externalUrl("vscode://file/home/a.c:3")).not.toBeNull();
    for (const bad of [
      "file:///etc/passwd",
      "javascript:alert(1)",
      "ms-msdt:/id",
      "vscode://publisher.extension/run",
      "vscode://user:secret@vscode-remote/ssh-remote+desk/a",
      "not a link",
      undefined,
    ]) {
      expect(externalUrl(bad)).toBeNull();
    }
  });

  it("lets a popup open only a web page", () => {
    expect(webUrl("http://example.com")).toBe("http://example.com/");
    expect(webUrl("vscode://file/home/a.c")).toBeNull();
  });

  it("reads the address in a mail link", () => {
    expect(mailtoAddress("mailto:person%40example.com?subject=x")).toBe("person@example.com");
    expect(mailtoAddress("https://example.com")).toBeNull();
  });
});
