import { describe, expect, it } from "vite-plus/test";

import { catParts } from "@t3tools/backplane/cat";
import {
  CHATS_PROJECT_ID,
  CREW_PROJECT_ID,
  crewOrder,
  projectOfThread,
  quietBotRow,
  roomEntries,
  roomOfThread,
  roomRow,
  roomThreadId,
  type Crew,
  type HubBot,
} from "@t3tools/backplane/crew";

const bot = (id: string, uber = false): HubBot => ({
  id,
  name: id,
  thread: `thread-${id}`,
  look: 0,
  color: "",
  uber,
  delete: !uber,
});
const room = { id: "r1", name: "Layout", members: ["ada"], delete: true };
const crew: Crew = { bots: [bot("ada"), bot("bub", true)], rooms: [room], swarms: [] };

describe("the crew's place in the thread list", () => {
  it("puts the uberbot first and rooms after the bots", () => {
    expect(crewOrder(crew)).toEqual(["thread-bub", "thread-ada", "room:r1"]);
  });

  it("lists a bot's chat under the crew and other threads of no project apart", () => {
    const row = quietBotRow(bot("ada"));
    expect(projectOfThread({ ...row, project: "" }, crew)).toBe(CREW_PROJECT_ID);
    expect(projectOfThread({ ...row, id: "other", project: "" }, crew)).toBe(CHATS_PROJECT_ID);
    expect(projectOfThread({ ...row, project: "p1" }, crew)).toBe("p1");
  });
});

describe("a room as a thread", () => {
  it("is told from a real thread by its id", () => {
    expect(roomOfThread(roomThreadId("r1"))).toBe("r1");
    expect(roomOfThread("t1")).toBeNull();
    expect(roomOfThread(null)).toBeNull();
  });

  it("counts the hub's seconds as milliseconds and marks news", () => {
    const post = { id: "m1", from: "ada", text: "done", at: 1_790_000_000 };
    expect(roomRow(room, post, true)).toMatchObject({
      updatedAt: 1_790_000_000_000,
      status: "finished",
      preview: "done",
    });
    expect(roomRow(room, undefined, false).status).toBe("inactive");
  });

  it("names the bot that posted and leaves the person's words alone", () => {
    const entries = roomEntries([
      { id: "m1", from: "you", text: "is it solid?", at: 1 },
      { id: "m2", from: "ada", text: "yes", at: 2 },
    ]);
    expect(entries.map(({ kind, text }) => ({ kind, text }))).toEqual([
      { kind: "user", text: "is it solid?" },
      { kind: "assistant", text: "**ada**\n\nyes" },
    ]);
  });
});

describe("a cat at rest", () => {
  const part = { name: "tail", d: "M 0 0 Z", fill: 0x0000ff, stroke: null, sw: 1, alpha: 255 };
  const move = { px: 1, py: 2, per: 1000, delay: 0, ease: "io" };

  it("draws each part where its movements start", () => {
    expect(catParts([{ ...part, anims: [{ ...move, k: "rot", from: -4, to: 10 }] }])).toMatchObject(
      [{ fill: "#0000ff", stroke: "none", opacity: 1, transform: "rotate(-4 1 2)" }],
    );
  });

  it("leaves out a part that starts unseen", () => {
    expect(catParts([{ ...part, anims: [{ ...move, k: "op", from: 0, to: 1 }] }])).toEqual([]);
  });
});
