import { describe, expect, it } from "vite-plus/test";

import { osFamily, requestFor } from "./report";

describe("osFamily", () => {
  it("names the system and nothing else", () => {
    expect(["MacIntel", "Win32", "Linux x86_64", "iPhone", "Other"].map(osFamily)).toEqual([
      "macos",
      "windows",
      "linux",
      "ios",
      "",
    ]);
  });
});

describe("requestFor", () => {
  const from = { version: "1.2.3", os: "linux" };
  it("puts the person's words first and says where they came from", () => {
    const text = requestFor({ text: " The board is blank ", details: "Open it twice" }, from);
    expect(text.split("\n\n").slice(0, 2)).toEqual(["The board is blank", "Open it twice"]);
    expect(text).toContain("(version 1.2.3, linux)");
  });
  it("leaves out steps and a system that were not given", () => {
    const text = requestFor({ text: "Blank", details: " " }, { version: "1.2.3", os: "" });
    expect(text.split("\n\n")).toHaveLength(2);
    expect(text).toContain("(version 1.2.3)");
  });
});
