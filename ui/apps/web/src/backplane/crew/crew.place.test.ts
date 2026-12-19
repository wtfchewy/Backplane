import { expect, it } from "vite-plus/test";

import {
  CHATS_PROJECT_ID,
  CREW_PROJECT_ID,
  menuItemsOf,
  placeOf,
  roomThreadId,
} from "@t3tools/backplane/crew";

it("offers a terminal and files only where there is a folder", () => {
  const started = { id: "t1", started: true, folder: false };
  const draft = { id: "d1", started: false, folder: false };
  expect(placeOf(undefined, draft)).toEqual({ terminal: false, files: false });
  expect(placeOf("p1", draft)).toEqual({ terminal: true, files: true });
  expect(placeOf(CHATS_PROJECT_ID, draft)).toEqual({ terminal: false, files: false });
  expect(placeOf(CHATS_PROJECT_ID, started)).toEqual({ terminal: true, files: false });
  expect(placeOf(CREW_PROJECT_ID, started)).toEqual({ terminal: true, files: true });
  expect(placeOf(CREW_PROJECT_ID, { ...started, id: roomThreadId("r1") })).toEqual({
    terminal: false,
    files: false,
  });
});

it("offers the crew nothing that only a project's thread can do", () => {
  const items = ["find", "pin", "settle", "rename", "copy-thread", "delete"].map((id) => ({ id }));
  expect(menuItemsOf("p1", items)).toEqual(items);
  expect(menuItemsOf(CREW_PROJECT_ID, items).map(({ id }) => id)).toEqual(["find", "copy-thread"]);
});
