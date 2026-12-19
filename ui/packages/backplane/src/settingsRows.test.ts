import { describe, expect, it } from "vite-plus/test";

import {
  choiceLabel,
  controlsOf,
  hubRowId,
  layoutOf,
  openableUrl,
  searchLinesOf,
  type HubRow,
  inThisApp,
} from "./settingsRows.ts";

const button = (label: string, action: string, value: string, on = false) => ({
  label,
  action,
  value,
  on,
});
const page = (rows: ReadonlyArray<HubRow>) => ({ id: "p", title: "Page", subtitle: "", rows });

describe("controlsOf", () => {
  it("draws On and Off as a switch that sends the other one", () => {
    const controls = controlsOf([
      button("On", "setting", "a=on", true),
      button("Off", "setting", "a=off"),
      button("Test sound", "notify-sound-test", ""),
    ]);
    expect(controls).toMatchObject({ kind: "switch", on: true, press: { value: "a=off" } });
    expect(controls.extra).toHaveLength(1);
  });

  it("draws one setting's values as a choice and keeps what is not a value beside it", () => {
    const controls = controlsOf([
      button("English", "setting", "voice.model=v2", true),
      button("25 languages", "setting", "voice.model=v3"),
      button("Check", "voice-op", "status"),
    ]);
    expect(controls).toMatchObject({ kind: "choice", current: { label: "English" } });
    expect(controls.extra.map((extra) => extra.label)).toEqual(["Check"]);
  });

  it("keeps actions as buttons, such as a chain's moves and separate toggles", () => {
    expect(
      controlsOf([
        button("Move up", "setting", "fallback.chain=b,a"),
        button("Remove", "setting", "fallback.chain=b"),
      ]).kind,
    ).toBe("buttons");
    expect(
      controlsOf([
        button("Scratch that", "setting", "voice.cmd.scratch=on"),
        button("New line", "setting", "voice.cmd.newline=on"),
      ]).kind,
    ).toBe("buttons");
  });
});

describe("choiceLabel", () => {
  it("names agents as they are written and starts other bare values with a capital", () => {
    const label = (name: string) => choiceLabel(button(name, "setting", "x=1"));
    expect(["opencode", "omp", "pan sideways", "Either (auto)"].map(label)).toEqual([
      "OpenCode",
      "Oh My Pi",
      "Pan sideways",
      "Either (auto)",
    ]);
    expect(label("tscircuit")).toBe("tscircuit");
  });
});

describe("layoutOf", () => {
  it("groups rows under their headings, drops empty ones and sets the advanced apart", () => {
    const layout = layoutOf(
      page([
        {
          label: "First",
          buttons: [button("On", "setting", "x=on"), button("Off", "setting", "x=off")],
        },
        { label: "Extensions" },
        {
          label: "Skills",
          note: "Shared",
          kind: "head",
          buttons: [button("Add", "skill-view", "add")],
        },
        { label: "none", kind: "empty" },
        { label: "API keys", note: "Stored here", intro: true },
        { label: "No keys yet" },
        { label: "Developer", adv: true },
        { label: "Replay", note: "n", adv: true, buttons: [button("Replay", "ob-replay", "")] },
      ]),
    );
    expect(layout.sections.map((section) => [section.title, section.rows.length])).toEqual([
      ["Page", 1],
      ["Skills", 1],
      ["API keys", 1],
    ]);
    expect(layout.sections[1]!.actions).toHaveLength(1);
    expect(layout.advanced.map((section) => section.title)).toEqual(["Developer"]);
  });

  it("leaves out settings only another client reads", () => {
    const layout = layoutOf(
      page([{ label: "Theme", note: "n", buttons: [button("Dark", "setting", "ui.theme=dark")] }]),
    );
    expect(layout.sections).toEqual([]);
  });
});

it("finds a row by its label, note and other words", () => {
  const lines = searchLinesOf({
    id: "notifications",
    title: "Notifications",
    group: "App",
    words: "Quiet hours\nWebhook",
    notes: "Hold alerts\nPOST",
    also: "night dnd\n",
    aka: "",
  });
  expect(lines[0]).toEqual({ label: "Quiet hours", terms: "Hold alerts night dnd" });
  expect(hubRowId("notifications", "Quiet hours")).toBe("hub-notifications-quiet-hours");
});

it("opens web pages and nothing else", () => {
  expect(openableUrl("https://backplane.works/privacy")).not.toBeNull();
  expect(openableUrl("javascript:alert(1)")).toBeNull();
});

it("offers Backplane's KiCad without promising it inside the window", () => {
  const note = "Backplane KiCad 10 goes beside it and opens inside Backplane.";
  expect(inThisApp({ label: "Install Backplane KiCad", note }).note).toBe(
    "Backplane KiCad 10 goes beside it and lets agents edit.",
  );
});
