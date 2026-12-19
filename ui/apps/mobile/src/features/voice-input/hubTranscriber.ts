/**
 * The hub's voice engine writes the words (docs/PHONE-DATA.md, Dictation): the recording goes there
 * while it is made. A hub with no engine set up leaves it to the phone's own, when it has one.
 */
import type { HubConnection } from "@t3tools/backplane/hub";
import {
  DictationRefused,
  openHubDictation,
  type HubDictation,
} from "@t3tools/backplane/voice/dictation";
import { messageFromError } from "@t3tools/client-runtime/errors";
import {
  throwIfVoiceTranscriptionAborted,
  VoiceTranscriptionError,
  type PreparedVoiceTranscription,
  type VoiceTranscriber,
} from "@t3tools/client-runtime/voice-input";

import type { RecordingTail } from "./recordingTail";

const READ_EVERY_MS = 200;

const asVoiceError = (cause: unknown) =>
  new VoiceTranscriptionError({
    code: cause instanceof DictationRefused ? "unavailable" : "transcription-failed",
    ...messageFromError(cause instanceof Error ? cause : new Error(String(cause))),
    cause,
  });

export function createHubTranscriber(input: {
  readonly hub: HubConnection;
  readonly thread: string;
  readonly local: VoiceTranscriber | null;
  readonly openRecording: (uri: string) => RecordingTail;
}): VoiceTranscriber {
  return {
    async prepare({ signal }) {
      throwIfVoiceTranscriptionAborted(signal);
      let failed: Error | null = null;
      let local: PreparedVoiceTranscription | null = null;
      let tail: RecordingTail | null = null;
      let reading: ReturnType<typeof setInterval> | undefined;

      const stopReading = () => {
        clearInterval(reading);
        tail?.close();
        tail = null;
      };
      signal.addEventListener("abort", stopReading, { once: true });

      const instead = async (cause: unknown) => {
        throwIfVoiceTranscriptionAborted(signal);
        if (!input.local) throw asVoiceError(cause);
        local = await input.local.prepare({ signal });
        return local;
      };
      // The recorder starts on the press: what it hears before the hub answers waits in the file.
      const opened: Promise<HubDictation | null> = openHubDictation({
        hub: input.hub,
        draft: input.thread,
        signal,
        onError: (error) => {
          failed = error;
          stopReading();
        },
      }).catch(async (cause: unknown) => {
        await instead(cause);
        return null;
      });
      void opened.catch(() => undefined);

      return {
        get locale() {
          return local?.locale ?? "auto";
        },
        async start(uri) {
          const dictation = await opened;
          if (!dictation || signal.aborted) return null;
          const recording = input.openRecording(uri);
          tail = recording;
          reading = setInterval(() => {
            const heard = recording.read();
            if (heard.length > 0) dictation.feed(heard);
          }, READ_EVERY_MS);
          return null;
        },
        async transcribe(uri, options) {
          const dictation = await opened;
          if (!dictation) return local!.transcribe(uri, options);
          try {
            if (failed) throw failed;
            const rest = (tail ?? input.openRecording(uri)).read();
            stopReading();
            if (rest.length > 0) dictation.feed(rest);
            return await dictation.finish();
          } catch (cause) {
            stopReading();
            return (await instead(cause)).transcribe(uri, options);
          }
        },
      };
    },
  };
}
