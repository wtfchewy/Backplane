import { describe, expect, it } from "vite-plus/test";

import { alertOf, pathOf, threadPathOf, type HubAlert } from "./alert";

const desk = {
  environmentId: "a1",
  routes: ["http://100.64.0.2:3787/", "http://desk.local:3787/"],
};
const lab = { environmentId: "b2", routes: ["https://lab.example.ts.net/"] };
const alert = (change: Partial<HubAlert>): HubAlert => ({
  thread: "t9",
  link: "",
  hub: "",
  key: "k",
  ...change,
});

describe("alertOf", () => {
  it("reads the payload APNs delivered, which Expo keeps on the trigger", () => {
    const content = { data: {} } as never;
    const payload = { thread: "t9", link: "", hub: "http://desk.local:3787", key: "k", aps: {} };
    expect(alertOf({ content, trigger: { type: "push", payload } as never })).toEqual(
      alert({ hub: "http://desk.local:3787" }),
    );
  });
});

describe("pathOf", () => {
  it("opens the thread on the hub whose address sent it", () => {
    expect(pathOf(alert({ hub: "http://desk.local:3787" }), [lab, desk])).toBe("/threads/a1/t9");
    expect(pathOf(alert({ thread: "x~t 1", hub: "https://lab.example.ts.net" }), [desk, lab])).toBe(
      "/threads/b2/x~t%201",
    );
  });

  it("trusts an unknown address only when there is one hub it could be", () => {
    expect(pathOf(alert({ hub: "http://moved:1" }), [desk])).toBe("/threads/a1/t9");
    expect(pathOf(alert({ hub: "http://moved:1" }), [desk, lab])).toBeNull();
    expect(pathOf(alert({}), [])).toBeNull();
  });

  it("opens the account of an expired sign-in", () => {
    expect(pathOf(alert({ link: "account:claude-2" }), [desk])).toBe(
      "/settings/hubs/a1/accounts?account=claude-2",
    );
  });

  it("opens nothing for an alert without a thread", () => {
    expect(pathOf(alert({ thread: "" }), [desk])).toBeNull();
  });
});

it("knows the thread on screen under its own pages too", () => {
  expect(threadPathOf("/threads/a1/t9/files/board.kicad_pcb")).toBe("/threads/a1/t9");
  expect(threadPathOf("/settings/hubs")).toBeNull();
});
