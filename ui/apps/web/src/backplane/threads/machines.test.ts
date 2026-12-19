import { expect, it } from "vite-plus/test";

import { targetsOf } from "./machines";

const machines = [
  { value: "", label: "All" },
  { value: "@here", label: "desk" },
  { value: "workshop", label: "workshop", away: true },
];

it("offers a thread every other machine, and a thread of another machine only this one", () => {
  expect(targetsOf("t1", machines).map(({ value }) => value)).toEqual(["workshop"]);
  expect(targetsOf("l1~t1", machines).map(({ value }) => value)).toEqual(["@here"]);
  expect(targetsOf("t1", [])).toEqual([]);
});
