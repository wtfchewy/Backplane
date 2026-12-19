/**
 * Dictation, heard by the hub (docs/PHONE-DATA.md, Dictation): the device records, the hub's voice
 * engine writes. The hub is given an empty draft, so what it writes is the words alone and the
 * composer puts them where its own caret was.
 */
import type { HubConnection, HubVoiceFrame } from "../hub.ts";
import { audioSessionOf, sendAudio, type AudioSender, type AudioSession } from "./audio.ts";
import { showDictation, type DictationView } from "./dictationView.ts";
import { applyVoiceEdit, NOTHING_HEARD, type VoiceEdit } from "./voiceEdit.ts";

/** The hub itself ends a session a few seconds after the last piece. */
const FINISH_LIMIT_MS = 12_000;

export class DictationRefused extends Error {
  override readonly name = "DictationRefused";
}

export interface HubDictation {
  readonly feed: AudioSender["feed"];
  readonly finish: () => Promise<string>;
}

export async function openHubDictation(input: {
  readonly hub: HubConnection;
  /** The draft the words are for: a thread, or a draft that is no thread yet. */
  readonly draft: string;
  readonly signal: AbortSignal;
  readonly onError: (error: Error) => void;
  /** Makes room for this one; what it returns is told when it is over, and whether the hub ended it. */
  readonly hold?: () => Promise<(ended: boolean) => void>;
}): Promise<HubDictation> {
  const { hub, draft, signal } = input;
  const over = Promise.withResolvers<void>();
  const release = await input.hold?.();
  let held = NOTHING_HEARD;
  let view: DictationView | null = null;
  let session: AudioSession | null = null;
  let ended = false;
  let finishing = false;
  let audio: AudioSender | null = null;

  const close = (heard = true) => {
    if (ended) return;
    ended = true;
    audio?.stop();
    stopListening();
    stopClose();
    signal.removeEventListener("abort", abort);
    over.resolve();
    release?.(heard);
  };
  const fail = (error: Error) => {
    if (ended) return;
    const reported = finishing || signal.aborted;
    close(false);
    void hub.call("voice.stop", { thread: draft }).catch(() => undefined);
    if (!reported) input.onError(error);
  };
  const abort = () => fail(new Error("Dictation was cancelled."));

  const stopListening = hub.onVoice((frame: HubVoiceFrame) => {
    if (frame.thread !== draft) return;
    if (frame.ev === "edit") held = applyVoiceEdit(held, frame as unknown as VoiceEdit);
    else if (frame.ev === "view") {
      view = frame.view as DictationView;
      if (view.on || session === null) return;
      // Before the recording ends, it stopped by itself: the engine failed.
      if (finishing) close();
      else fail(new DictationRefused(view.note || "Dictation stopped."));
    }
  });
  const stopClose = hub.onClose(() => fail(new Error("The hub closed the connection.")));
  signal.addEventListener("abort", abort, { once: true });

  const started = await hub
    .call<{ readonly path?: string; readonly session?: string }>("voice.start", {
      thread: draft,
      draft: "",
      caret: 0,
    })
    .catch((error: unknown) => {
      close();
      throw error;
    });
  session = audioSessionOf(started);
  if (session === null) {
    close();
    // The reason is sent as a frame too, which may come after the reply.
    const refused = await hub
      .call<{ readonly view?: DictationView }>("voice.view", { thread: draft })
      .catch(() => null);
    throw new DictationRefused(refused?.view?.note || "The hub could not start dictation.");
  }
  if (signal.aborted) {
    abort();
    signal.throwIfAborted();
  }
  audio = sendAudio(hub, session, fail);

  return {
    feed: (pcm) => {
      if (!ended && !finishing) audio?.feed(pcm);
    },
    finish: async () => {
      finishing = true;
      await audio?.end();
      const limit = setTimeout(() => close(false), FINISH_LIMIT_MS);
      await hub.call("voice.stop", { thread: draft }).catch(() => undefined);
      await over.promise;
      clearTimeout(limit);
      signal.throwIfAborted();
      const last = view as DictationView | null;
      if (held.text.trim() === "" && last?.bad) throw new DictationRefused(last.note);
      if (last) showDictation(draft, last);
      return held.text.trim();
    },
  };
}
