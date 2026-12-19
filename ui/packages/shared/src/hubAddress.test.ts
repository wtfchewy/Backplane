import { describe, expect, it } from "vite-plus/test";

import { deriveWsBaseUrl, normalizeHttpBaseUrl } from "./advertisedEndpoint.ts";
import { hubAddress, hubMount, hubPath } from "./hubAddress.ts";

const ID = "0b0e4c2a-1111-4222-8333-444455556666";
const CLOUD = `https://ent.example.com/v1/relay/hub/${ID}`;

describe("hub addresses", () => {
  it("keeps a Cloud Hub's path and no other", () => {
    expect(hubMount(`/v1/relay/hub/${ID.toUpperCase()}/ws`)).toBe(`/v1/relay/hub/${ID}`);
    expect(hubMount(`/v1/relay/hub/${ID}f/ws`)).toBe("");
    expect(hubMount("/v1/relay/hub/mine/ws")).toBe("");
    expect(hubMount("/pair")).toBe("");
    expect(hubAddress(new URL(`${CLOUD}/pair#invite=1`))).toBe(CLOUD);
    expect(hubAddress(new URL("http://192.168.1.5:3801/path?q"))).toBe("http://192.168.1.5:3801");
  });

  it("reads the hub's address from its socket's", () => {
    expect(hubAddress(new URL(`${CLOUD.replace("https", "wss")}/ws?token=1`))).toBe(CLOUD);
    expect(hubPath(new URL(`${CLOUD}/api/auth/session`))).toBe("/api/auth/session");
    expect(hubPath(new URL("http://hub:3787/hello"))).toBe("/hello");
  });

  it("stays in a saved connection's addresses", () => {
    expect(normalizeHttpBaseUrl(`${CLOUD}/pair?x=1`)).toBe(`${CLOUD}/`);
    expect(normalizeHttpBaseUrl("http://hub:3787/pair")).toBe("http://hub:3787/");
    expect(deriveWsBaseUrl(CLOUD)).toBe(`${CLOUD.replace("https", "wss")}/`);
  });
});
