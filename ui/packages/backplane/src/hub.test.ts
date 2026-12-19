import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { hubSocketUrl } from "./host.ts";
import { HubConnection } from "./hub.ts";

const CLOUD = "https://ent.example.com/v1/relay/hub/0b0e4c2a-1111-4222-8333-444455556666";

class QuietSocket extends EventTarget {
  binaryType = "";
  send() {}
  close() {}
}

afterEach(() => vi.unstubAllGlobals());

const requestFrom = (url: string, token?: string) => {
  const hub = new HubConnection(hubSocketUrl({ url, ...(token === undefined ? {} : { token }) }));
  const request = hub.request("/file?path=a");
  hub.close();
  return request;
};

describe("a hub's address", () => {
  it("is in front of its socket and of every request", () => {
    vi.stubGlobal("WebSocket", QuietSocket);
    expect(hubSocketUrl({ url: `${CLOUD}/`, token: "t" })).toBe(
      `${CLOUD.replace("https", "wss")}/ws?token=t&data=1&enc=json`,
    );
    expect(requestFrom(`${CLOUD}/`, "t")).toEqual({
      url: `${CLOUD}/file?path=a`,
      headers: { Authorization: "Bearer t" },
    });
    expect(requestFrom("http://hub:3787/", "t").url).toBe("http://hub:3787/file?path=a");
  });

  it("is the page's own in a browser", () => {
    vi.stubGlobal("WebSocket", QuietSocket);
    expect(requestFrom("http://hub:3787")).toEqual({ url: "/file?path=a", headers: {} });
  });
});
