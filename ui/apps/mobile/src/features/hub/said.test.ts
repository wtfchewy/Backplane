import type { HubHello, HubNoticeFrame, HubPush } from "@t3tools/backplane/hub";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { askOf, HubSays } from "./said";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const hello: HubHello = { name: "bench", version: "1", epoch: "1" };
const star = { token: "s", text: "Star", url: "", label: "", repo: "", why: "" };
const usage = { token: "u", text: "Counts", off: "Turn off", settings: "Settings" };

function fakeHub(greeting: Partial<HubHello>, answers: Readonly<Record<string, unknown>> = {}) {
  const notices: Array<(frame: HubNoticeFrame) => void> = [];
  const pushes: Array<(push: HubPush) => void> = [];
  const closes: Array<() => void> = [];
  const asked: Array<string> = [];
  return {
    asked,
    say: (frame: HubNoticeFrame) => notices.forEach((listener) => listener(frame)),
    push: (push: HubPush) => pushes.forEach((listener) => listener(push)),
    drop: () => closes.forEach((listener) => listener()),
    hub: {
      hello: Promise.resolve({ ...hello, ...greeting }),
      call: async <T>(method: string, params: Record<string, unknown> = {}) => {
        asked.push("action" in params ? `${method}:${String(params.action)}` : method);
        if (!(method in answers)) throw new Error("unknown method");
        return answers[method] as T;
      },
      onNotice: (listener: (frame: HubNoticeFrame) => void) => {
        notices.push(listener);
        return () => undefined;
      },
      onPush: (listener: (push: HubPush) => void) => {
        pushes.push(listener);
        return () => undefined;
      },
      onClose: (listener: () => void) => {
        closes.push(listener);
        return () => undefined;
      },
    },
  };
}

describe("HubSays", () => {
  it("keeps the word of a restart until the hub is back, or five minutes", async () => {
    const says = new HubSays(() => true);
    const first = fakeHub({ notice: { text: "Safe mode", tone: "warn" } });
    says.attach(first.hub);
    await vi.advanceTimersByTimeAsync(0);
    expect(says.said().notice?.text).toBe("Safe mode");
    first.say({ t: "hub.restarting", text: "Restarting…" });
    first.drop();
    expect(says.said()).toMatchObject({ restarting: "Restarting…", notice: null });

    const second = fakeHub({ hubBack: JSON.stringify({ text: "It crashed" }) });
    says.attach(second.hub);
    await vi.advanceTimersByTimeAsync(0);
    expect(says.said()).toMatchObject({ restarting: null, back: "It crashed" });
    await vi.advanceTimersByTimeAsync(8_000);
    expect(says.said().back).toBeNull();

    second.say({ t: "hub.restarting", text: "Again" });
    second.drop();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(says.said().restarting).toBeNull();
  });

  it("asks one question at a time and says once that the usage notice was seen", async () => {
    const says = new HubSays(() => true);
    const { hub, asked, push } = fakeHub(
      {},
      {
        "telemetry.notice": { notice: usage },
        "telemetry.notice.act": {},
        "star.offer": { offer: star },
        "gitpush.notice": { notice: null },
      },
    );
    says.attach(hub);
    await vi.advanceTimersByTimeAsync(0);
    expect(askOf(says.said())?.kind).toBe("usage");
    says.usageShown("u");
    says.usageShown("u");
    expect(asked.filter((method) => method === "telemetry.notice.act:shown")).toHaveLength(1);
    await says.answerUsage("u", "close");
    expect(askOf(says.said())?.kind).toBe("star");
    push({ k: "secondMachinePrompt", secondMachinePrompt: { target_mid: "m" } });
    expect(askOf(says.said())?.kind).toBe("machine");
  });

  it("asks about updates only while somebody looks", async () => {
    const says = new HubSays(() => true);
    const update = { version: "2", current: "1", state: "downloading", line: "" };
    const { hub, asked } = fakeHub({}, { "update.status": update });
    says.attach(hub);
    await vi.advanceTimersByTimeAsync(60_000);
    const reads = () => asked.filter((method) => method === "update.status").length;
    expect(reads()).toBe(0);
    const leave = says.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(4_100);
    expect(reads()).toBe(3);
    leave();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads()).toBe(3);
  });
});
