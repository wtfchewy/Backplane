import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { HubBrowserFrame, HubConnection } from "@t3tools/backplane/hub";
import { BrowserPage } from "./page";

const THREAD = "t1";
const TABS = JSON.stringify({
  tabs: [{ id: "a", title: "Docs", url: "https://docs.example", active: true }],
});

function fakeHub(refuse?: string) {
  const sent: Array<Record<string, unknown>> = [];
  const listeners = new Set<(frame: HubBrowserFrame) => void>();
  const hub = {
    pairedBrowser: false,
    onBrowser: (listener: (frame: HubBrowserFrame) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    call: async (method: string, params: Record<string, unknown>) => {
      sent.push({ method, ...params });
      if (method === "subscribe") return { sub: 7, tabs: TABS, drive: "" };
      if (params.op === refuse) throw new Error("take over the browser first");
      return params.op === "copy" ? { text: "picked" } : {};
    },
  };
  return {
    hub: hub as unknown as HubConnection,
    sent,
    ops: () => sent.flatMap((call) => (call.method === "browser" ? [call.op] : [])),
    push: (frame: HubBrowserFrame) => listeners.forEach((listener) => listener(frame)),
    listeners,
  };
}

describe("BrowserPage", () => {
  const pictures = vi.fn(async () => new Response("jpeg"));
  beforeEach(() => {
    vi.stubGlobal("fetch", pictures);
    vi.stubGlobal("document", { hidden: false });
    pictures.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the hub's tabs and picture, and stops watching when hidden", async () => {
    const { hub, sent, listeners } = fakeHub();
    const page = new BrowserPage(hub, THREAD);
    const hide = page.show();
    await vi.waitFor(() => expect(page.state.picture).toMatch(/^blob:/u));
    expect(page.state.url).toBe("https://docs.example");
    hide();
    await vi.waitFor(() => expect(sent.at(-1)).toEqual({ method: "unsubscribe", sub: 7 }));
    expect(listeners.size).toBe(0);
    page.dispose();
  });

  it("takes the page over before it goes to an address", async () => {
    const { hub, ops, sent } = fakeHub();
    const page = new BrowserPage(hub, THREAD);
    await page.navigate("https://example.com");
    expect(ops()).toEqual(["takeover", "navigate"]);
    expect(sent.at(-1)?.url).toBe("https://example.com");
    expect(page.state.driving).toBe(true);
  });

  it("shows a refusal and does not go on after it", async () => {
    const { hub, ops } = fakeHub("takeover");
    const page = new BrowserPage(hub, THREAD);
    await page.navigate("https://example.com");
    expect(ops()).toEqual(["takeover"]);
    expect(page.state.error).toBe("take over the browser first");
    expect(page.state.driving).toBe(false);
  });

  it("follows the agent taking the page back, and only its own thread's frames", async () => {
    const { hub, push } = fakeHub();
    const page = new BrowserPage(hub, THREAD);
    const hide = page.show();
    push({ t: "info", info: { [`drive.${THREAD}`]: "takeover" } });
    expect(page.state.driving).toBe(true);
    push({ t: "info", info: { [`drive.${THREAD}`]: "" } });
    expect(page.state.driving).toBe(false);
    push({ t: "browser.download", bot: "other", name: "a.pdf", id: "d1" });
    expect(page.state.download).toBeNull();
    push({ t: "browser.download", bot: THREAD, name: "a.pdf", id: "d1" });
    expect(page.state.download).toEqual({ name: "a.pdf", url: "/browser-download?id=d1" });
    hide();
  });

  it("gives the selected text of the page", async () => {
    const { hub } = fakeHub();
    expect(await new BrowserPage(hub, THREAD).selection("copy")).toBe("picked");
  });
});
