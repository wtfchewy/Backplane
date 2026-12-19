import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { backplaneFetch } from "./fetch";
import {
  invitationFromCode,
  isCloudPairing,
  pair,
  readInvitation,
  readSavedPairing,
} from "./pairing";

const SECRET = "0123456789abcdef0123456789abcdef";
const CLOUD = "https://ent.example.com/v1/relay/hub/0b0e4c2a-1111-4222-8333-444455556666";

const answers = (routes: Readonly<Record<string, unknown>>) => {
  const asked: Array<string> = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    asked.push(String(input));
    const body = routes[String(input)];
    if (body === undefined) throw new TypeError("no route");
    return new Response(JSON.stringify(body), {
      headers: { "content-type": "application/json" },
    });
  });
  return asked;
};

afterEach(() => vi.unstubAllGlobals());

describe("addresses of a hub", () => {
  it("are origins, with a Cloud Hub's path", () => {
    const routes = encodeURIComponent(
      JSON.stringify([`${CLOUD}/x`, "http://192.168.1.5:3801/path?q", "http://u:p@evil:1"]),
    );
    expect(readInvitation(`http://100.1.2.3:3801/pair#invite=${SECRET}&routes=${routes}`)).toEqual({
      secret: SECRET,
      routes: ["http://100.1.2.3:3801", CLOUD, "http://192.168.1.5:3801"],
    });
    expect(invitationFromCode(`${CLOUD}/pair`, "abcd-2345")?.routes).toEqual([CLOUD]);
    expect(readSavedPairing(`http://a:1/#token=${SECRET}`)?.address).toBe("http://a:1");
  });

  it("tell a Cloud account's hub from a paired one", () => {
    expect(isCloudPairing(`${CLOUD}/#token=bpe_u_abc`)).toBe(true);
    expect(isCloudPairing(`http://a:1/#token=${SECRET}`)).toBe(false);
    expect(isCloudPairing("not a link")).toBe(false);
  });

  it("carry every request of a pairing", async () => {
    const asked = answers({
      [`${CLOUD}/hello`]: { backplane: "1.0.0", id: "abc", name: "Cloud" },
      [`${CLOUD}/auth/enroll`]: { token: SECRET },
    });
    vi.stubGlobal("__DEV__", false);
    const hub = await pair({ secret: SECRET, routes: [CLOUD] }, "Phone");
    expect(hub).toMatchObject({ id: "abc", token: SECRET, routes: [CLOUD] });
    expect(asked).toEqual([`${CLOUD}/hello`, `${CLOUD}/auth/enroll`]);
  });

  it("stay in front of the paths the connection asks", async () => {
    const asked = answers({
      [`${CLOUD}/hello`]: { backplane: "1.0.0", id: "abc", name: "Cloud" },
      [`${CLOUD}/client/capabilities`]: {},
      [`${CLOUD}/file?path=a`]: {},
    });
    const descriptor = await backplaneFetch(`${CLOUD}/.well-known/t3/environment`);
    expect(await descriptor.json()).toMatchObject({ environmentId: "abc", label: "Cloud" });
    const session = await backplaneFetch(`${CLOUD}/api/auth/session`, {
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect(await session.json()).toMatchObject({ authenticated: true });
    expect((await backplaneFetch(`${CLOUD}/api/projects`)).status).toBe(503);
    await backplaneFetch(`${CLOUD}/file?path=a`);
    expect(asked).toEqual([
      `${CLOUD}/hello`,
      `${CLOUD}/client/capabilities`,
      `${CLOUD}/file?path=a`,
    ]);
  });
});
