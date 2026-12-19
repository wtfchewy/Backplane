import { expect, it } from "vite-plus/test";

import type { HubEntry } from "./hub.ts";
import { canDelete, newsLinks, undrawnImages, unreadNews } from "./entries.ts";

const entry = (over: Partial<HubEntry>): HubEntry => ({
  id: "m1",
  kind: "assistant",
  text: "",
  at: 1,
  ...over,
});

it("offers Delete on what the person and an agent wrote", () => {
  expect(canDelete("t1", entry({}))).toBe(true);
  expect(canDelete("t1", entry({ kind: "user" }))).toBe(true);
  for (const kind of ["tool", "ask", "note", "step"] as const) {
    expect(canDelete("t1", entry({ kind }))).toBe(false);
  }
});

it("offers no Delete on a reply being written, another machine's thread or an unknown message", () => {
  expect(canDelete("t1", entry({ live: true }))).toBe(false);
  expect(canDelete("link~t1", entry({}))).toBe(false);
  expect(canDelete("t1", undefined)).toBe(false);
});

it("draws the pictures a reply only names", () => {
  const text = "See out/top.png and ![bottom](out/bottom.png) ![far](<out/a b.png>)";
  const images = ["out/top.png", "out/bottom.png", "out/a b.png"];
  expect(undrawnImages(entry({ text, images }))).toEqual(["out/top.png"]);
  expect(undrawnImages(entry({}))).toEqual([]);
});

it("sends a web address to the browser and the hub's own to the hub", () => {
  const item = { kind: "landed", title: "Merged" };
  const links = [
    { label: "Open thread", url: "backplane://thread/t1" },
    { label: "PR #12", url: "https://github.com/example/repo/pull/12" },
  ];
  expect(newsLinks({ ...item, links }).map(({ web }) => web)).toEqual([false, true]);
  expect(newsLinks({ ...item, refLabel: "Open", refUrl: "backplane://thread/t2" })).toEqual([
    { label: "Open", url: "backplane://thread/t2", web: false },
  ]);
});

it("counts the news nobody marked read", () => {
  const item = { kind: "landed", title: "Merged" };
  expect(
    unreadNews([{}, { push: { items: [item, item] } }, { push: { acked: true, items: [item] } }]),
  ).toBe(2);
});
