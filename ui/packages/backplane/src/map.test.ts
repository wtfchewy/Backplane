import { describe, expect, it } from "vite-plus/test";

import type { HubEntry, HubThread } from "./hub.ts";
import { eventsBetween, hubAnswer, hubDecision, projectionOf, threadShellOf } from "./map.ts";

const thread: HubThread = {
  id: "t1",
  project: "p1",
  title: "Route the USB pair",
  state: "idle",
  updatedAt: 1_700_000_000_000,
  pinned: false,
  settled: false,
  archived: false,
  provider: "claude",
  model: "",
  runtime: "approval-required",
  waiting: 0,
  status: "finished",
};

const entry = (id: string, kind: HubEntry["kind"], extra: Partial<HubEntry> = {}): HubEntry => ({
  id,
  kind,
  text: id,
  at: 1_700_000_000_000,
  ...extra,
});

const ask = (state: "open" | "answered") =>
  entry("ask:q1", "ask", {
    ask: {
      id: "q1",
      kind: "approval",
      state,
      question: "Bash: rm -rf build/",
      options: [
        { id: "accept", label: "Allow" },
        { id: "session", label: "Allow for this session" },
        { id: "decline", label: "Decline" },
      ],
    },
  });

const planAsk = (state: "open" | "answered") =>
  entry("ask:q2", "ask", {
    ask: { id: "q2", kind: "plan", state, question: "## Plan\n1. Widen the traces" },
  });

let events = 0;
const nextEvent = () => `e${++events}`;

describe("threadShellOf", () => {
  it("never calls a thread supervised unless the hub says so", () => {
    expect(threadShellOf({ ...thread, runtime: "" }).runtimeMode).toBe("full-access");
    expect(threadShellOf({ ...thread, runtime: "something-new" }).runtimeMode).toBe("full-access");
    expect(threadShellOf(thread).runtimeMode).toBe("approval-required");
  });

  it("shows a proposed plan as ready to review, not as a question", () => {
    const planMode = { phase: "pending", interaction: "default", once: false, pending: true };
    const planned = { ...thread, state: "asking", waiting: 1, planMode } as const;
    const shell = threadShellOf(planned);
    expect(shell).toMatchObject({
      status: "completed",
      interactionMode: "plan",
      hasActionableProposedPlan: true,
      pendingRuntimeRequest: null,
    });
    // Something else it asks for comes first.
    expect(threadShellOf({ ...planned, waiting: 2 })).toMatchObject({ status: "waiting" });
    expect(threadShellOf({ ...planned, waiting: 2 }).pendingRuntimeRequest).not.toBeNull();
  });

  it("says a thread waits on the person while a question is open", () => {
    const shell = threadShellOf({ ...thread, state: "asking", waiting: 1 });
    expect(shell.status).toBe("waiting");
    expect(shell.pendingRuntimeRequest).not.toBeNull();
    expect(shell.activeRunId).not.toBeNull();
  });
});

describe("projectionOf", () => {
  it("starts a run at each message the person sent", () => {
    const projection = projectionOf({ ...thread, state: "working" }, [
      entry("note", "note"),
      entry("u1", "user"),
      entry("a1", "assistant"),
      entry("u2", "user"),
      entry("cmd", "tool", { tool: { name: "Bash", summary: "ls", state: "running" } }),
    ]);
    expect(projection.runs.map((run) => run.status)).toEqual(["completed", "running"]);
    expect(projection.turnItems.map((item) => item.runId)).toEqual([
      null,
      "run:u1",
      "run:u1",
      "run:u2",
      "run:u2",
    ]);
    expect(projection.turnItems.at(-1)).toMatchObject({
      type: "command_execution",
      input: "ls",
      status: "running",
    });
  });

  it("says which tool ran and on what", () => {
    const { turnItems } = projectionOf(thread, [
      entry("t", "tool", {
        tool: { name: "viewer_show", summary: "psu.kicad_sch", state: "done" },
      }),
    ]);
    expect(turnItems[0]).toMatchObject({
      type: "dynamic_tool",
      toolName: "viewer_show",
      title: "viewer show · psu.kicad_sch",
    });
  });

  it("leaves out what only the agent reads", () => {
    const projection = projectionOf(thread, [entry("hidden", "user", { agentOnly: true })]);
    expect(projection.runs).toEqual([]);
    expect(projection.turnItems).toEqual([]);
  });

  it("keeps an entry's ordinal when older history loads in front of it", () => {
    const before = projectionOf(thread, [entry("u2", "user")]);
    const after = projectionOf(thread, [entry("u1", "user"), entry("u2", "user")], {
      firstIndex: 1,
    });
    expect(after.turnItems[1]!.ordinal).toBe(before.turnItems[0]!.ordinal);
  });
});

describe("eventsBetween", () => {
  it("sends only what changed, the run before its items", () => {
    const before = projectionOf(thread, [entry("u1", "user")]);
    const after = projectionOf({ ...thread, state: "working" }, [
      entry("u1", "user"),
      entry("u2", "user"),
    ]);
    const types = eventsBetween(before, after, nextEvent)!.map((event) => event.type);
    expect(types).toEqual(["run.created", "message.updated", "turn-item.updated"]);
  });

  it("resolves an approval once it is answered", () => {
    const before = projectionOf(thread, [entry("u1", "user"), ask("open")]);
    const after = projectionOf(thread, [entry("u1", "user"), ask("answered")]);
    const request = eventsBetween(before, after, nextEvent)!.find(
      (event) => event.type === "runtime-request.updated",
    );
    expect(request?.payload).toMatchObject({ id: "q1", status: "resolved" });
  });

  it("shows a plan as a card of its own and closes it once it is answered", () => {
    const before = projectionOf(thread, [entry("u1", "user"), planAsk("open")]);
    expect(before.runtimeRequests).toEqual([]);
    expect(before.turnItems.at(-1)).toMatchObject({
      type: "proposed_plan",
      planId: "plan:q2",
      markdown: "## Plan\n1. Widen the traces",
    });
    const after = projectionOf(thread, [entry("u1", "user"), planAsk("answered")]);
    const closed = eventsBetween(before, after, nextEvent)!.find(
      ({ type }) => type === "plan.updated",
    );
    expect(closed?.payload).toMatchObject({ id: "plan:q2", status: "completed" });
  });

  it("asks for a fresh snapshot when an entry went away", () => {
    const before = projectionOf(thread, [entry("u1", "user"), entry("a1", "assistant")]);
    expect(
      eventsBetween(before, projectionOf(thread, [entry("u1", "user")]), nextEvent),
    ).toBeNull();
  });
});

describe("answers", () => {
  it("turns a decision into an option the card offered", () => {
    const { ask: card } = ask("open");
    expect(hubDecision(card, "accept")).toBe("accept");
    expect(hubDecision(card, "acceptForSession")).toBe("session");
    expect(hubDecision(card, "decline")).toBe("decline");
    expect(hubDecision(card, "cancel")).toBe("decline");
    // A card without a session choice is allowed once.
    const once = { ...card!, options: [{ id: "accept", label: "Allow" }] };
    expect(hubDecision(once, "acceptForSession")).toBe("accept");
  });

  it("sends one answer, several picks as one line", () => {
    expect(hubAnswer({ q1: "USB-C" })).toBe("USB-C");
    expect(hubAnswer({ q1: ["USB-C", "Micro-B"] })).toBe("USB-C, Micro-B");
    expect(hubAnswer(undefined)).toBe("");
  });
});

describe("a message someone else sent the agent", () => {
  it("starts a turn of its own and names its sender", () => {
    const at = 1_790_000_000_000;
    const entries: ReadonlyArray<HubEntry> = [
      { id: "m1", kind: "user", text: "check the pour", at },
      { id: "a1", kind: "assistant", text: "solid", at: at + 4_000 },
      {
        id: "m2",
        kind: "note",
        incoming: true,
        label: "From Rex in #Layout",
        text: "and the heater?",
        at: at + 120_000,
      },
    ];
    const { runs, messages } = projectionOf(thread, entries);
    expect(runs.map((run) => run.userMessageId)).toEqual(["m1", "m2"]);
    expect(runs[0]!.completedAt?.epochMilliseconds).toBe(at + 4_000);
    expect(messages.at(-1)).toMatchObject({
      role: "user",
      createdBy: "agent",
      linkedSender: { title: "Rex in #Layout" },
    });
  });
});

describe("a note", () => {
  it("is a failure when the hub says so", () => {
    const note = (tone: string) => ({ ...entry(tone, "note"), tone, text: "x" });
    const { turnItems } = projectionOf(thread, ["error", "bad", "warn", "info"].map(note));
    expect(turnItems.map((item) => ("level" in item ? item.level : ""))).toEqual([
      "error",
      "error",
      "warning",
      "info",
    ]);
  });
});

describe("a room's posts", () => {
  it("are no steps of the person's turn, which would fold all but the last", () => {
    const { turnItems } = projectionOf({ ...thread, id: "room:r1" }, [
      entry("m1", "user"),
      entry("a1", "assistant"),
      entry("a2", "assistant"),
    ]);
    expect(turnItems.map((item) => item.runId)).toEqual(["run:m1", null, null]);
  });
});

describe("a stopped turn", () => {
  it("is over, not waiting on background work", () => {
    const stopped = { ...thread, state: "idle" as const, status: "inactive" };
    const projection = projectionOf(stopped, [entry("m1", "user"), entry("a1", "assistant")]);
    expect(threadShellOf(stopped, { projection }).status).toBe("completed");
    expect(threadShellOf(stopped).status).toBe("idle");
  });
});

describe("a design change", () => {
  it("says which file changed, not its record", () => {
    const { turnItems } = projectionOf(thread, [
      { ...entry("s1", "step"), text: '{"e":"m1"}', label: "Design change · board.kicad_pcb" },
    ]);
    expect(turnItems[0]).toMatchObject({ message: "Design change · board.kicad_pcb" });
  });
});

describe("a turn the hub started", () => {
  const hidden = (id: string, at: number) => entry(id, "user", { agentOnly: true, at });

  it("is a run of its own, without a message", () => {
    const { runs, messages } = projectionOf({ ...thread, state: "working" }, [
      entry("m1", "user", { at: 1_000 }),
      entry("a1", "assistant", { at: 2_000 }),
      hidden("h1", 900_000),
      entry("s1", "step", { at: 901_000 }),
    ]);
    expect(runs.map(({ status }) => status)).toEqual(["completed", "running"]);
    expect(runs[1]?.startedAt).not.toEqual(runs[0]?.startedAt);
    expect(messages.map(({ id }) => id)).toEqual(["m1", "a1"]);
  });

  it("is the turn already running when its answer has not come", () => {
    const { runs } = projectionOf({ ...thread, state: "working" }, [
      entry("m1", "user"),
      hidden("h1", 1_700_000_100_000),
    ]);
    expect(runs).toHaveLength(1);
  });
});

it("keeps a card out of the turn around it, and a thought inside", () => {
  const { messages, turnItems, runs } = projectionOf(thread, [
    entry("ask", "user"),
    entry("thought", "note", { tone: "thinking" }),
    entry("reply", "assistant"),
    entry("card", "handoff", { handoff: { from: "t2", title: "Layout", summary: "Moved U1" } }),
  ]);
  expect(runs).toHaveLength(1);
  expect(turnItems.map(({ type }) => type)).toEqual([
    "user_message",
    "reasoning",
    "assistant_message",
    "assistant_message",
  ]);
  expect(messages.map(({ runId }) => runId)).toEqual([runs[0]!.id, runs[0]!.id, null]);
});
