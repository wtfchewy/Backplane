import { beforeEach, expect, it, vi } from "vite-plus/test";

const capture = vi.hoisted(() => ({ feed: (_: Float32Array) => {}, cancelled: 0 }));
vi.mock("~/speech/browserMicrophones", () => ({ chooseRecordingMicrophone: async () => "" }));
vi.mock("~/speech/browserPcmCapture", () => ({
  createBrowserPcmCapture: (
    _: unknown,
    prepare: () => Promise<{ streaming: { feed: (pcm: Float32Array) => void } }>,
  ) => ({
    cancelRecording: () => (capture.cancelled += 1),
    recorder: { prepareToRecordAsync: async () => {}, record: () => {} },
    transcriber: {
      prepare: async () => {
        capture.feed = (await prepare()).streaming.feed;
      },
    },
  }),
}));

import type { HubConnection, HubVoiceFrame } from "@t3tools/backplane/hub";
import { AlwaysOnListener, holdAlwaysOn, useAlwaysOn, type SpokenMessage } from "./alwaysOn";

const posted: string[] = [];
const open = { thread: "t1" };
beforeEach(() => {
  open.thread = "t1";
  posted.length = 0;
  capture.cancelled = 0;
  vi.stubGlobal("fetch", async (path: string) => {
    posted.push(path);
    return { ok: true };
  });
});

function rig(started: unknown = { path: "/voice/in?s=a" }) {
  const calls: Array<readonly [string, Record<string, unknown>]> = [];
  const sent: SpokenMessage[] = [];
  let tell: (frame: HubVoiceFrame) => void = () => {};
  const hub = {
    request: (path: string) => ({ url: path, headers: {} }),
    onVoice: (listener: typeof tell) => {
      tell = listener;
      return () => (tell = () => {});
    },
    call: async (method: string, params: Record<string, unknown>) => {
      calls.push([method, params]);
      if (method === "voice.stop") say("view", { view: { on: false } });
      return method === "voice.start" ? started : {};
    },
  } as unknown as HubConnection;
  const say = (ev: string, rest: object = {}, thread = "t1") =>
    tell({ t: "voice", ev, thread, ...rest });
  const listener = new AlwaysOnListener({
    hub,
    thread: () => open.thread,
    send: (m) => sent.push(m),
  });
  const live = async () => {
    listener.settingChanged();
    say("always", { want: true, running: false });
    await vi.waitFor(() => expect(calls.at(-1)?.[0]).toBe("voice.start"));
    say("audio", { path: "/voice/in?s=a" });
    say("view", { view: { on: true } });
  };
  return { calls, sent, say, listener, live };
}

it("listens when it is turned on, and sends what was said where the hub says", async () => {
  const { calls, sent, say, live, listener } = rig();
  await live();
  expect(calls.at(-1)?.[1]).toMatchObject({ thread: "t1", always: true });
  capture.feed(new Float32Array(3_200));
  await vi.waitFor(() => expect(posted).toEqual(["/voice/in?s=a"]));
  say("edit", { del: 0, ins: "Ship it", adv: 7, cut: 0, seq: 1 });
  expect(useAlwaysOn.getState().words).toBe("Ship it");
  // A name said first moves the message to that thread.
  say("view", { view: { on: false } });
  say("view", { view: { on: true } }, "t2");
  say("command", { cmd: "send", voice: { via: "always" } }, "t2");
  expect(sent).toMatchObject([{ thread: "t2", text: "Ship it", voice: { via: "always" } }]);
  expect(calls.at(-1)).toEqual([
    "voice.act",
    { thread: "t2", action: "voice-clear", value: "", draft: "", cut: 1, seq: 1 },
  ]);
  // Words already sent, on their way when the message went.
  say("edit", { del: 0, ins: "late", adv: 4, cut: 0, seq: 2 }, "t2");
  expect(useAlwaysOn.getState().words).toBe("");
  listener.dispose();
});

it("sends nothing for a message that was called off", async () => {
  const { sent, say, live, listener } = rig();
  await live();
  say("edit", { del: 0, ins: "Never mind", adv: 10, cut: 0, seq: 1 });
  say("command", { cmd: "cancel" });
  expect(sent).toEqual([]);
  expect(useAlwaysOn.getState().words).toBe("");
  listener.dispose();
});

it("says why the hub does not listen, and lets the microphone go", async () => {
  const { say, listener } = rig({ path: "", error: "open a thread first" });
  listener.settingChanged();
  say("always", { want: true, running: false });
  await vi.waitFor(() => expect(useAlwaysOn.getState().note).toBe("open a thread first"));
  expect(useAlwaysOn.getState()).toMatchObject({ wanted: true, here: false });
  expect(capture.cancelled).toBe(1);
  listener.dispose();
});

it("makes room for another dictation and listens again after it", async () => {
  const { calls, live, listener } = rig();
  await live();
  const listenAgain = await holdAlwaysOn();
  expect(useAlwaysOn.getState().here).toBe(false);
  expect(posted).toEqual(["/voice/in?s=a&end=1"]);
  const before = calls.length;
  listenAgain(true);
  await vi.waitFor(() => expect(calls.slice(before).map(([m]) => m)).toContain("voice.start"));
  listener.dispose();
  expect((await holdAlwaysOn())(true)).toBeUndefined();
});

it("waits for a thread to open when there is nowhere to speak to", async () => {
  open.thread = "";
  const { calls, say, listener } = rig({ path: "", error: "no thread" });
  listener.settingChanged();
  say("always", { want: true, running: false });
  await vi.waitFor(() => expect(useAlwaysOn.getState().here).toBe(false));
  expect(useAlwaysOn.getState().note).toBe("");
  open.thread = "t9";
  listener.follow();
  await vi.waitFor(() =>
    expect(calls.filter(([m]) => m === "voice.start").at(-1)?.[1].thread).toBe("t9"),
  );
  listener.dispose();
});

it("does not ask for the microphone when a page only opens", async () => {
  const { calls, say, listener } = rig();
  say("always", { want: true, running: false });
  await Promise.resolve();
  expect(calls.map(([m]) => m)).toEqual(["voice.always"]);
  expect(useAlwaysOn.getState()).toMatchObject({ wanted: true, here: false });
  listener.dispose();
});

it("stops when it is turned off in Settings", async () => {
  const { calls, say, live, listener } = rig();
  await live();
  say("always", { want: false, running: true });
  await vi.waitFor(() => expect(calls.at(-1)?.[0]).toBe("voice.stop"));
  expect(useAlwaysOn.getState()).toMatchObject({ wanted: false, here: false });
  listener.dispose();
});
