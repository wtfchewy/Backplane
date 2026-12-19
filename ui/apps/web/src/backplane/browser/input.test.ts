import { describe, expect, it } from "vite-plus/test";

import { addressOf, NO_TABS, pageKeyOf, pagePointOf, tabsOf } from "./input";

describe("tabsOf", () => {
  it("reads the hub's tabs and takes the address from the active one", () => {
    const raw = JSON.stringify({
      tabs: [
        { id: "a", title: "One", url: "https://one.example" },
        { id: "b", title: "Two", url: "https://two.example", active: true },
      ],
    });
    expect(tabsOf(raw).url).toBe("https://two.example");
    expect(tabsOf(raw).tabs.map((tab) => tab.active)).toEqual([false, true]);
  });

  it("has no tabs for an empty or broken list", () => {
    expect(tabsOf("")).toEqual(NO_TABS);
    expect(tabsOf("{")).toEqual(NO_TABS);
    expect(tabsOf("{}")).toEqual(NO_TABS);
  });
});

describe("addressOf", () => {
  it.each([
    ["  https://example.com/a b ", "https://example.com/a b"],
    ["about:blank", "about:blank"],
    ["example.com", "https://example.com"],
    ["example.com/docs?x=1", "https://example.com/docs?x=1"],
    ["localhost:5173", "http://localhost:5173"],
    ["127.0.0.1", "http://127.0.0.1"],
    ["box:8080/path", "http://box:8080/path"],
    ["usb c receptacle", "https://www.google.com/search?q=usb+c+receptacle"],
    ["stm32", "https://www.google.com/search?q=stm32"],
    ["", ""],
  ])("%j goes to %j", (typed, address) => expect(addressOf(typed)).toBe(address));

  it("never opens another scheme", () => {
    for (const typed of ["javascript:alert(1)", "file:///etc/hosts", "data:text/html,x"]) {
      expect(addressOf(typed)).toMatch(/^https:\/\/www\.google\.com\/search\?/u);
    }
  });
});

describe("pagePointOf", () => {
  // A 1000x500 picture in a 500x500 box is 500x250 at the top.
  const wide = {
    left: 10,
    top: 20,
    width: 500,
    height: 500,
    pictureWidth: 1000,
    pictureHeight: 500,
  };

  it("places a click in thousandths of the page", () => {
    expect(pagePointOf(260, 145, wide)).toEqual({ x: 500, y: 500 });
    expect(pagePointOf(10, 20, wide)).toEqual({ x: 0, y: 0 });
  });

  it("ignores a click under or beside the picture", () => {
    expect(pagePointOf(260, 400, wide)).toBeNull();
    const tall = { ...wide, pictureWidth: 250, pictureHeight: 500 };
    expect(pagePointOf(20, 100, tall)).toBeNull();
    expect(pagePointOf(260, 100, { ...wide, pictureWidth: 0 })).toBeNull();
  });
});

describe("pageKeyOf", () => {
  const key = (name: string, mods = {}) =>
    pageKeyOf({
      key: name,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      ...mods,
    });

  it("presses named keys and editing chords", () => {
    expect(key("Enter")).toBe("Enter");
    expect(key("a", { metaKey: true })).toBe("ControlOrMeta+a");
    expect(key("z", { ctrlKey: true, shiftKey: true })).toBe("Shift+ControlOrMeta+z");
  });

  it("leaves characters to the text field and other chords to the app", () => {
    expect(key("q")).toBeNull();
    expect(key("é", { altKey: true })).toBeNull();
    expect(key("k", { metaKey: true })).toBeNull();
  });
});
