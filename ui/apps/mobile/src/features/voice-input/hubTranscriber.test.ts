import type { HubConnection } from "@t3tools/backplane/hub";
import type { VoiceTranscriber } from "@t3tools/client-runtime/voice-input";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createHubTranscriber } from "./hubTranscriber";
import { RecordingTail, wavDataStart } from "./recordingTail";

/** A recording as iOS writes it: the samples start after a padding chunk. */
function recording() {
  const header = new Uint8Array(64);
  const view = new DataView(header.buffer);
  const tag = (at: number, text: string) =>
    header.set(
      Array.from(text, (letter) => letter.charCodeAt(0)),
      at,
    );
  tag(0, "RIFF");
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  tag(36, "FLLR");
  view.setUint32(40, 12, true);
  tag(56, "data");
  let bytes = header;
  return {
    write: (samples: ArrayLike<number>) => {
      const next = new Uint8Array(bytes.length + samples.length);
      next.set(bytes);
      next.set(samples, bytes.length);
      bytes = next;
    },
    open: () => {
      let offset: number | null = 0;
      return {
        get offset() {
          return offset;
        },
        set offset(at) {
          offset = at;
        },
        get size() {
          return bytes.length;
        },
        readBytesSync: (length: number) => bytes.slice(offset ?? 0, (offset ?? 0) + length),
        close: () => undefined,
      };
    },
  };
}

function rig(reply: { readonly path?: string }) {
  const frames = new Set<(frame: never) => void>();
  const posted: Array<{ readonly url: string; readonly bytes: ReadonlyArray<number> }> = [];
  const say = (ev: string, body: object) => {
    for (const listener of frames) listener({ t: "voice", thread: "t1", ev, ...body } as never);
  };
  const view = (on: boolean, note = "") =>
    say("view", { view: { on, note, bad: note !== "", fixes: [], ask: null } });
  vi.stubGlobal("fetch", async (url: string, init: { readonly body: Uint8Array }) => {
    posted.push({ url, bytes: [...init.body] });
    if (url.endsWith("&end=1")) {
      say("edit", { del: 0, ins: "Move C4 closer", adv: 14, to: 14 });
      view(false);
    }
    return { ok: true };
  });
  const hub = {
    request: (path: string) => ({ url: `http://hub${path}`, headers: {} }),
    onClose: () => () => undefined,
    onVoice: (listener: (frame: never) => void) => {
      frames.add(listener);
      return () => frames.delete(listener);
    },
    call: async (method: string) => {
      const refusal = { note: "No voice engine is set up.", fixes: [], ask: null };
      if (method === "voice.view") return { view: refusal };
      if (method !== "voice.start") return {};
      view(Boolean(reply.path));
      return reply;
    },
  } as unknown as HubConnection;
  const file = recording();
  const heard = vi.fn(async () => "Heard here");
  const local: VoiceTranscriber = {
    prepare: async () => ({ locale: "en-US", transcribe: heard }),
  };
  const make = (own: VoiceTranscriber | null) =>
    createHubTranscriber({
      hub,
      thread: "t1",
      local: own,
      openRecording: () => new RecordingTail(file.open),
    });
  return { file, posted, local, make };
}

const signal = () => new AbortController().signal;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("finds the samples behind the padding, once the header is whole", () => {
  const bytes = recording().open().readBytesSync(64);
  expect(wavDataStart(bytes)).toBe(64);
  expect(wavDataStart(bytes.slice(0, 50))).toBeNull();
});

it("sends the recording to the hub while it is made, and the hub writes the words", async () => {
  vi.useFakeTimers();
  const { file, posted, local, make } = rig({ path: "/voice/in?s=a" });
  const prepared = await make(local).prepare({ signal: signal() });
  file.write(new Uint8Array(6_401).fill(1));
  expect(await prepared.start!("file:///r.wav", { signal: signal() })).toBeNull();
  await vi.advanceTimersByTimeAsync(200);
  expect(posted.map(({ bytes }) => bytes.length)).toEqual([6_400]);
  file.write([2, 2, 2]);
  expect(await prepared.transcribe("file:///r.wav", { signal: signal() })).toBe("Move C4 closer");
  expect(posted.at(-1)).toEqual({ url: "http://hub/voice/in?s=a&end=1", bytes: [1, 2, 2, 2] });
});

it("hears it here when the hub has no voice engine, and says the hub's reason when it cannot", async () => {
  const { local, make } = rig({});
  const prepared = await make(local).prepare({ signal: signal() });
  expect(await prepared.start!("file:///r.wav", { signal: signal() })).toBeNull();
  expect(await prepared.transcribe("file:///r.wav", { signal: signal() })).toBe("Heard here");
  expect(prepared.locale).toBe("en-US");

  const alone = await make(null).prepare({ signal: signal() });
  await expect(alone.start!("file:///r.wav", { signal: signal() })).rejects.toThrow(
    "No voice engine is set up.",
  );
});
