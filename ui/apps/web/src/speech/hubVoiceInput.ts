import {
  VoiceTranscriptionError,
  type VoiceInputFailure,
} from "@t3tools/client-runtime/voice-input";
import { messageFromError } from "@t3tools/client-runtime/errors";

import type { HubConnection } from "@t3tools/backplane/hub";
import { DictationRefused, openHubDictation } from "@t3tools/backplane/voice/dictation";
import { holdAlwaysOn } from "../backplane/voice/alwaysOn";
import { createBrowserPcmCapture } from "./browserPcmCapture";

/** A refusal is the hub's own words: dictation is not set up, or another one is running. */
const asVoiceError = (cause: unknown) =>
  cause instanceof DictationRefused
    ? new VoiceTranscriptionError({ code: "unavailable", message: cause.message, cause })
    : cause;

/** Records in the page and lets the hub's voice engine write the words. */
export function createHubVoiceInputPlatform(input: {
  readonly hub: HubConnection;
  readonly getDraft: () => string;
  readonly getMicrophoneId: () => string | Promise<string>;
  readonly onLevel: (level: number) => void;
  readonly onError: (failure: VoiceInputFailure) => void;
}) {
  return createBrowserPcmCapture(input, async ({ signal }) => {
    const dictation = await openHubDictation({
      hub: input.hub,
      draft: input.getDraft(),
      signal,
      // One microphone session at a time on the hub: the one that was always on listens again after.
      hold: holdAlwaysOn,
      onError: (error) => input.onError({ ...messageFromError(error), code: "unavailable" }),
    }).catch((cause: unknown) => {
      throw asVoiceError(cause);
    });
    const finish = () =>
      dictation.finish().catch((cause: unknown) => {
        throw asVoiceError(cause);
      });
    return {
      locale: "auto",
      streaming: { feed: dictation.feed, finish },
      // A recording that ended before the hub was ready is sent whole.
      transcribe: async (uri) => {
        const recording = await (await fetch(uri, { signal })).arrayBuffer();
        dictation.feed(new Float32Array(recording));
        return finish();
      },
    };
  });
}
