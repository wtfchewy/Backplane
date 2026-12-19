/**
 * Always-on dictation (docs/voice.md, "Always on"): the page records for as long as it is on, and
 * the hub decides when a message starts, which thread it is for and when it is sent.
 */
import { create } from "zustand";

import { chooseRecordingMicrophone } from "~/speech/browserMicrophones";
import { createBrowserPcmCapture } from "~/speech/browserPcmCapture";
import { randomUUID } from "~/lib/utils";
import type { HubConnection, HubVoiceFrame } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { audioSessionOf, sendAudio, type AudioSender } from "@t3tools/backplane/voice/audio";
import { applyVoiceEdit, NOTHING_HEARD, type VoiceEdit } from "@t3tools/backplane/voice/voiceEdit";

export interface AlwaysOnState {
  /** Turned on in Settings. */
  readonly wanted: boolean;
  /** This page is the one that records. */
  readonly here: boolean;
  /** The hub is hearing it now. */
  readonly live: boolean;
  readonly paused: string;
  /** Why it does not listen. */
  readonly note: string;
  /** The message being said. */
  readonly words: string;
  /** The hub sends the message soon, unless more is said. */
  readonly sending: boolean;
}

const OFF: AlwaysOnState = {
  wanted: false,
  here: false,
  live: false,
  paused: "",
  note: "",
  words: "",
  sending: false,
};

/** A press on the hub's Voice page that turns it on or off. */
export const ALWAYS_ON_SETTING = "voice.always=";

export const useAlwaysOn = create<AlwaysOnState>()(() => OFF);
const show = (change: Partial<AlwaysOnState>) => useAlwaysOn.setState(change);

/** How long the hub may take to end a session before another dictation asks for the microphone. */
const END_LIMIT_MS = 5_000;

export interface SpokenMessage {
  readonly id: string;
  readonly thread: string;
  readonly text: string;
  /** How it was said, for the message's mark. */
  readonly voice: unknown;
}

export interface AlwaysOnInput {
  readonly hub: HubConnection;
  /** The thread on screen, empty for none: the hub then uses the assistant's chat. */
  readonly thread: () => string;
  readonly send: (message: SpokenMessage) => void;
}

let current: AlwaysOnListener | null = null;

export class AlwaysOnListener {
  readonly #input: AlwaysOnInput;
  readonly #stopFrames: () => void;
  #recording: AbortController | null = null;
  #cancelRecording: (() => void) | null = null;
  #audio: AudioSender | null = null;
  #held = NOTHING_HEARD;
  #thread = "";
  #waits = false;
  /** The person just turned it on, so the browser may ask for the microphone. */
  #pressed = false;
  /** The hub counts a session's sends and edits, so words on their way are not written twice. */
  #cuts = 0;
  #seq = 0;
  #ended: (() => void) | null = null;

  constructor(input: AlwaysOnInput) {
    this.#input = input;
    this.#stopFrames = input.hub.onVoice((frame) => this.#frame(frame));
    // oxlint-disable-next-line typescript/no-this-alias -- the page has one listener, which its buttons reach through here
    current = this;
    this.#ask();
  }

  /** It was turned on or off in Settings. */
  settingChanged(): void {
    this.#pressed = true;
    this.#ask();
  }

  /** The answer comes as an `always` frame. */
  #ask(): void {
    void this.#input.hub.call("voice.always", {}).catch(() => undefined);
  }

  dispose(): void {
    this.#stopFrames();
    this.#release();
    if (current === this) current = null;
    useAlwaysOn.setState(OFF);
  }

  /** Listens here. The browser asks for the microphone the first time. */
  async listen(): Promise<void> {
    if (this.#recording) return;
    const recording = new AbortController();
    this.#recording = recording;
    show({ here: true, note: "" });
    const { signal } = recording;
    const capture = createBrowserPcmCapture(
      {
        getMicrophoneId: chooseRecordingMicrophone,
        onLevel: () => undefined,
        onError: ({ message }) => this.#fail(message),
      },
      async () => ({
        locale: "auto",
        streaming: { feed: (pcm) => this.#audio?.feed(pcm), finish: async () => "" },
        transcribe: async () => "",
      }),
    );
    this.#cancelRecording = capture.cancelRecording;
    try {
      await capture.transcriber.prepare({ signal });
      await capture.recorder.prepareToRecordAsync(signal);
      capture.recorder.record();
      this.#thread = this.#input.thread();
      this.#waits = false;
      // Where the audio goes comes as a frame, now and each time the hub listens again.
      const started = await this.#input.hub.call<{
        readonly path?: string;
        readonly session?: string;
        readonly error?: string;
      }>("voice.start", { thread: this.#thread, draft: "", caret: 0, always: true });
      // Refused: the hub's words came with the view before this.
      const { paused, note } = useAlwaysOn.getState();
      if (audioSessionOf(started) !== null || paused) return;
      // With no thread open and no assistant there is nowhere to speak to, until one opens.
      this.#waits = this.#thread === "";
      this.#fail(this.#waits ? "" : (started.error ?? note));
    } catch (error) {
      if (!signal.aborted) this.#fail(reason(error));
    }
  }

  /** Stops listening until the person asks again. */
  async mute(): Promise<void> {
    if (!this.#recording) return;
    const wasLive = useAlwaysOn.getState().live;
    const ended = Promise.withResolvers<void>();
    this.#ended = ended.resolve;
    const audio = this.#audio;
    this.#audio = null;
    this.#release();
    await Promise.all([
      audio?.end(),
      this.#input.hub.call("voice.stop", { thread: this.#thread }).catch(() => undefined),
    ]);
    if (!wasLive) {
      this.#ended = null;
      return;
    }
    const limit = setTimeout(ended.resolve, END_LIMIT_MS);
    await ended.promise;
    clearTimeout(limit);
    this.#ended = null;
  }

  /** The next message goes to the thread now on screen. */
  follow(): void {
    const thread = this.#input.thread();
    if (!thread) return;
    if (this.#waits && useAlwaysOn.getState().wanted) void this.listen();
    if (this.#recording && thread !== this.#thread) this.#act("voice-target", { value: thread });
  }

  /** More is coming: do not send yet. */
  keepTalking(): void {
    this.#act("voice-hold", { thread: this.#thread });
    show({ sending: false });
  }

  #act(action: string, extra: Readonly<Record<string, unknown>>): void {
    void this.#input.hub
      .call("voice.act", { thread: "", action, value: "", draft: "", ...extra })
      .catch(() => undefined);
  }

  #release(): void {
    this.#recording?.abort();
    this.#recording = null;
    this.#cancelRecording?.();
    this.#cancelRecording = null;
    this.#audio?.stop();
    this.#audio = null;
    this.#held = NOTHING_HEARD;
    show({ here: false, live: false, paused: "", words: "", sending: false });
  }

  #fail(note: string): void {
    this.#release();
    show({ note });
    void this.#input.hub.call("voice.stop", { thread: this.#thread }).catch(() => undefined);
  }

  #frame(frame: HubVoiceFrame): void {
    if (frame.ev === "always") return this.#wanted(frame);
    if (frame.ev === "view" && this.#ended) {
      if ((frame.view as { readonly on?: boolean }).on === false) this.#ended();
      return;
    }
    if (!this.#recording) return;
    switch (frame.ev) {
      case "audio": {
        const session = audioSessionOf({ path: frame.path, session: frame.session });
        this.#audio?.stop();
        // A session that ended is followed by another; with none, nobody hears the microphone.
        const audio =
          session &&
          sendAudio(this.#input.hub, session, ({ message }) =>
            setTimeout(() => {
              if (this.#audio === audio) this.#fail(message);
            }, END_LIMIT_MS),
          );
        this.#audio = audio;
        this.#held = NOTHING_HEARD;
        this.#cuts = 0;
        this.#seq = 0;
        show({ words: "", sending: false });
        return;
      }
      case "view": {
        const view = frame.view as {
          readonly on: boolean;
          readonly note?: string;
          readonly bad?: boolean;
          readonly always?: { readonly paused?: string };
        };
        if (view.on) this.#thread = frame.thread;
        else if (frame.thread !== this.#thread) return;
        show({
          live: view.on,
          paused: view.always?.paused ?? "",
          note: view.bad ? (view.note ?? "") : "",
        });
        return;
      }
      case "edit": {
        if (typeof frame.cut === "number" && frame.cut < this.#cuts) return;
        if (typeof frame.seq === "number") this.#seq = frame.seq;
        this.#held = applyVoiceEdit(this.#held, frame as unknown as VoiceEdit);
        show({ words: this.#held.text });
        return;
      }
      case "countdown":
        return show({ sending: Number(frame.ms) > 0 });
      case "command":
        return this.#command(frame);
    }
  }

  #wanted(frame: HubVoiceFrame): void {
    const wanted = frame.want === true;
    const pressed = this.#pressed;
    const turnedOn = wanted && !useAlwaysOn.getState().wanted;
    this.#pressed = false;
    show({ wanted });
    if (!wanted) return void this.mute();
    if (!turnedOn || frame.running === true) return;
    if (pressed) return void this.listen();
    // A page that opens listens only where the microphone is allowed already.
    void microphoneAllowed().then((allowed) => {
      if (allowed && current === this) void this.listen();
    });
  }

  #command(frame: HubVoiceFrame): void {
    const text = this.#held.text.trim();
    this.#held = NOTHING_HEARD;
    this.#cuts += 1;
    this.#act("voice-clear", { thread: frame.thread, cut: this.#cuts, seq: this.#seq });
    show({ words: "", sending: false });
    if (frame.cmd !== "send" || !text) return;
    this.#input.send({ id: randomUUID(), thread: frame.thread, text, voice: frame.voice });
  }
}

async function microphoneAllowed(): Promise<boolean> {
  try {
    const { state } = await navigator.permissions.query({ name: "microphone" });
    return state === "granted";
  } catch {
    return false;
  }
}

export const alwaysOnListener = (): AlwaysOnListener | null => current;

/** Makes room for another dictation; what it returns listens again, told whether that one ended. */
export async function holdAlwaysOn(): Promise<(ended: boolean) => void> {
  const listener = current;
  if (!listener || !useAlwaysOn.getState().here) return () => undefined;
  await listener.mute();
  const listen = () => {
    if (current === listener && useAlwaysOn.getState().wanted) void listener.listen();
  };
  // A dictation that broke off may still be ending on the hub, which takes one at a time.
  return (ended) => {
    if (ended) listen();
    else setTimeout(listen, END_LIMIT_MS);
  };
}
