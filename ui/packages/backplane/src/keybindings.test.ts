import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_KEYBINDINGS } from "@t3tools/shared/keybindings";

import { resolveKeybindings, withKeybinding, withoutKeybinding } from "./keybindings.ts";

const keysOf = (changed: Parameters<typeof resolveKeybindings>[0], command: string) =>
  resolveKeybindings(changed).filter((rule) => rule.command === command).length;

describe("keybindings", () => {
  const original = DEFAULT_KEYBINDINGS.find((rule) => rule.command === "sidebar.toggle")!;

  it("replaces a default and gets it back when the change is removed", () => {
    const changed = withKeybinding([], {
      command: "sidebar.toggle",
      key: "mod+shift+y",
      replace: original,
    })!;
    expect(changed).toEqual([{ command: "sidebar.toggle", key: "mod+shift+y" }]);
    expect(withoutKeybinding(changed, changed[0]!)).toEqual([]);
    expect(keysOf([], "sidebar.toggle")).toBe(1);
  });

  it("keeps a command's other defaults when one is added", () => {
    const changed = withKeybinding([], { command: "sidebar.toggle", key: "mod+shift+y" })!;
    expect(changed.map((rule) => rule.key)).toEqual([original.key, "mod+shift+y"]);
  });

  it("refuses a shortcut that cannot be read", () => {
    expect(withKeybinding([], { command: "sidebar.toggle", key: "mod+" })).toBeNull();
  });
});
