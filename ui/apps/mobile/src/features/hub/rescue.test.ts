import { readFileSync } from "node:fs";

import { mSource } from "gt-react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { HubRescue, hubHttp, panelOf, replyOf, waitOf, type HubAnswer } from "./rescue";

/** The table that holds the older apps to the same decisions. */
interface Case {
  readonly name: string;
  readonly code: number;
  readonly body: unknown;
  readonly text: string;
}
const cases = JSON.parse(
  readFileSync(new URL("../../../../../../test/mobile/hub_cases.json", import.meta.url), "utf8"),
) as {
  readonly panel: ReadonlyArray<
    Case & {
      readonly actions: ReadonlyArray<string>;
      readonly incidents: ReadonlyArray<string>;
      readonly firstAtMs?: number;
      readonly notice?: string;
    }
  >;
  readonly reply: ReadonlyArray<Case & { readonly poll: boolean }>;
  readonly step: ReadonlyArray<
    Case & {
      readonly elapsed: number;
      readonly moved: boolean;
      readonly done: boolean;
      readonly movedAfter: boolean;
    }
  >;
};

const answer = ({ code, body }: Case): HubAnswer => ({
  code,
  body: typeof body === "string" ? undefined : body,
});
const ours = (text: string) => text.replace("this phone's", "this device's");

describe("the shared cases", () => {
  it.each(cases.panel)("status: $name", (item) => {
    const panel = panelOf(answer(item));
    expect(mSource(panel.text)).toBe(ours(item.text));
    expect(panel.actions.map(({ id, label }) => `${id}:${mSource(label)}`)).toEqual(item.actions);
    expect(panel.incidents.map(({ what }) => what)).toEqual(item.incidents);
    if (item.firstAtMs) expect(panel.incidents[0]?.at).toBe(item.firstAtMs);
    if (item.notice !== undefined) expect(panel.notice?.text).toBe(item.notice);
  });

  it.each(cases.reply)("control: $name", (item) => {
    const reply = replyOf(answer(item));
    expect(mSource(reply.text)).toBe(ours(item.text));
    expect(reply.wait).toBe(item.poll);
  });

  it.each(cases.step)("waiting: $name", (item) => {
    const step = waitOf(answer(item), item.elapsed, item.moved);
    expect(mSource(step.text)).toBe(item.text);
    expect([step.done, step.moved]).toEqual([item.done, item.movedAfter]);
  });
});

const TOKEN = "0123456789abcdef0123456789abcdef";
const guard = {
  state: "running",
  text: "Running abc",
  actions: [{ id: "restart", label: "Restart" }],
};

/** A machine's answers by address and path; a path left out does not answer. */
function machines(answers: () => Readonly<Record<string, readonly [number, unknown]>>) {
  const asked: Array<{ readonly url: string; readonly credential: boolean }> = [];
  const http = hubHttp(
    "mine",
    async () => [
      { address: "http://10.0.0.1:3787", token: TOKEN },
      { address: "http://100.1.2.3:3787", token: TOKEN },
    ],
    async (url, init) => {
      asked.push({ url, credential: init.headers.authorization !== undefined });
      const answered = answers()[url];
      if (!answered) throw new TypeError("no route");
      return { status: answered[0], json: async () => answered[1] };
    },
  );
  return { asked, http };
}

describe("hubHttp", () => {
  it("gives the credential to this hub only", async () => {
    const { asked, http } = machines(() => ({
      "http://10.0.0.1:3787/hello": [200, { id: "another" }],
      "http://10.0.0.1:3787/healthz": [200, { status: "ok" }],
      "http://100.1.2.3:3787/hello": [200, { id: "mine" }],
      "http://100.1.2.3:3787/healthz": [200, { status: "ok" }],
      "http://100.1.2.3:3787/hub/status": [200, { guard }],
    }));
    expect((await http.status()).code).toBe(200);
    expect(asked.filter(({ credential }) => credential).map(({ url }) => url)).toEqual([
      "http://100.1.2.3:3787/hub/status",
    ]);
  });

  it("asks the guard of a hub that is down", async () => {
    const { http } = machines(() => ({
      "http://10.0.0.1:3787/hello": [503, { status: "down", rescue: 1 }],
      "http://10.0.0.1:3787/healthz": [503, { status: "down", rescue: 1 }],
      "http://10.0.0.1:3787/hub/status": [200, { guard, rescue: 1 }],
    }));
    expect(panelOf(await http.status()).text).toBe("Running abc");
  });
});

describe("HubRescue", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const base = "http://10.0.0.1:3787";
  let health: readonly [number, unknown] | null;
  let active: boolean;
  const start = () => {
    health = [200, { status: "ok" }];
    active = true;
    const hub = machines(() => ({
      [`${base}/hello`]: [200, { id: "mine" }],
      ...(health ? { [`${base}/healthz`]: health } : {}),
      [`${base}/hub/status`]: [200, { guard }],
      [`${base}/hub/control`]: [202, { ok: true, text: "restarting" }],
    }));
    const rescue = new HubRescue(hub.http, () => active);
    const polls = () => hub.asked.filter(({ url }) => url.endsWith("/healthz")).length;
    return { rescue, polls };
  };

  it("waits for a restart to show before it says the hub is up", async () => {
    const { rescue } = start();
    rescue.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    await rescue.send(rescue.state().panel!.actions[0]!);
    expect(rescue.state()).toMatchObject({ answer: "restarting", busy: true });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(mSource(rescue.state().progress)).toBe("Waiting for the hub…");
    health = null;
    await vi.advanceTimersByTimeAsync(2_000);
    health = [503, { status: "starting" }];
    await vi.advanceTimersByTimeAsync(2_000);
    expect(mSource(rescue.state().progress)).toBe("Hub is starting…");
    health = [200, { status: "ok" }];
    await vi.advanceTimersByTimeAsync(2_000);
    expect(mSource(rescue.state().progress)).toBe("Hub is up.");
    expect(rescue.state()).toMatchObject({ busy: false, panel: { text: "Running abc" } });
  });

  it("asks nothing in the background or once the screen is gone", async () => {
    const { rescue, polls } = start();
    const leave = rescue.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    await rescue.send(rescue.state().panel!.actions[0]!);
    const before = polls();
    active = false;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(polls()).toBe(before);
    active = true;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(polls()).toBeGreaterThan(before);
    const { rescue: left, polls: pollsLeft } = start();
    const stop = left.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    await left.send(left.state().panel!.actions[0]!);
    const asked = pollsLeft();
    stop();
    leave();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(pollsLeft()).toBe(asked);
  });

  it("gives up after three minutes", async () => {
    const { rescue } = start();
    rescue.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    await rescue.send(rescue.state().panel!.actions[0]!);
    health = null;
    await vi.advanceTimersByTimeAsync(182_000);
    expect(mSource(rescue.state().progress)).toBe("No answer from the hub after 3 minutes.");
    expect(rescue.state().busy).toBe(false);
  });
});
