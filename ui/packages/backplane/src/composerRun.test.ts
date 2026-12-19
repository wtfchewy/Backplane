import { describe, expect, it } from "vite-plus/test";

import { closeAnswer, commandCards, commandIn, putAnswer, takeAnswer } from "./composerRun.ts";

const commands = ["/btw", "/project", "/new-project"].map((word) => ({
  word,
  label: word,
  desc: word,
}));

describe("commandIn", () => {
  it.each([
    ["/btw", "/btw"],
    ["  /btw why?", "/btw"],
    ["/project\nboard", "/project"],
    ["/new-project board", "/new-project"],
    ["/projects", undefined],
    ["see /btw", undefined],
    ["", undefined],
  ])("reads %j as %s", (draft, word) => {
    expect(commandIn(commands, draft)?.word).toBe(word);
  });
});

describe("side answers", () => {
  it("fills the card that asked", () => {
    putAnswer("t1", { q: "why?", a: null });
    takeAnswer({ thread: "t1", q: "why?", a: "Because." });
    expect(commandCards().answers).toEqual({ t1: { q: "why?", a: "Because." } });
  });

  it("drops an answer to a closed or older question", () => {
    putAnswer("t1", { q: "new", a: null });
    takeAnswer({ thread: "t1", q: "old", a: "x" });
    expect(commandCards().answers.t1).toEqual({ q: "new", a: null });
    closeAnswer("t1");
    takeAnswer({ thread: "t1", q: "new", a: "x" });
    expect(commandCards().answers).toEqual({});
  });
});
