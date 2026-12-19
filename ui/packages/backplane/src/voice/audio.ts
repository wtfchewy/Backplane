/** What the microphone hears, to the hub: 16 kHz, 16 bits, in order, in pieces of about 200 ms. */
import { encodeSpeechPcm16 } from "@t3tools/shared/speech";

import type { HubConnection } from "../hub.ts";

const PIECE_BYTES = 6_400;

export interface AudioSession {
  readonly path: string;
  /** A browser paired with the hub names its session in a header; the machine's own app in the path. */
  readonly key: string;
}

/** Where the hub says this session's audio goes; null when it opened none. */
export function audioSessionOf(reply: {
  readonly path?: unknown;
  readonly session?: unknown;
}): AudioSession | null {
  if (typeof reply.path === "string" && reply.path) return { path: reply.path, key: "" };
  if (typeof reply.session === "string" && reply.session) {
    return { path: "/voice/in", key: reply.session };
  }
  return null;
}

export interface AudioSender {
  /** Samples, or samples already in the hub's format. */
  readonly feed: (pcm: Float32Array | Uint8Array) => void;
  /** Sends what is left and tells the hub that was all. */
  readonly end: () => Promise<void>;
  /** Nothing more is sent: the session is over. */
  readonly stop: () => void;
}

export function sendAudio(
  hub: HubConnection,
  { path, key }: AudioSession,
  onFail: (error: Error) => void,
): AudioSender {
  let pieces = new Uint8Array(0);
  let sending: Promise<void> = Promise.resolve();
  let stopped = false;
  const fail = (words: string) => {
    if (stopped) return;
    stopped = true;
    onFail(new Error(words));
  };
  const post = (body: Uint8Array<ArrayBuffer>, last: boolean) => {
    sending = sending.then(async () => {
      if (stopped) return;
      try {
        const { url, headers } = hub.request(last && !key ? `${path}&end=1` : path);
        const response = await fetch(url, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            ...(key ? { "X-Voice-Session": key } : {}),
            ...(key && last ? { "X-Voice-End": "1" } : {}),
          },
          body,
        });
        // The session is over on the hub: the pieces waiting behind this one have nowhere to go.
        if (!response.ok && !last) fail("The hub stopped taking the recording.");
      } catch {
        fail("The recording did not reach the hub.");
      }
    });
  };
  return {
    feed: (pcm) => {
      if (stopped) return;
      const more = pcm instanceof Uint8Array ? pcm : encodeSpeechPcm16(pcm);
      const joined = new Uint8Array(pieces.length + more.length);
      joined.set(pieces);
      joined.set(more, pieces.length);
      const whole = joined.length - (joined.length % PIECE_BYTES);
      for (let at = 0; at < whole; at += PIECE_BYTES) {
        post(joined.slice(at, at + PIECE_BYTES), false);
      }
      pieces = joined.slice(whole);
    },
    end: () => {
      post(pieces, true);
      pieces = new Uint8Array(0);
      return sending;
    },
    stop: () => {
      stopped = true;
    },
  };
}
