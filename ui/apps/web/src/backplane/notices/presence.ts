/**
 * What the hub is told about who is looking (`desk.look`): the thread on screen, whether the
 * window has the focus and when the person last did something. While someone is here the hub
 * keeps their phone quiet, so an untouched window must never look used.
 */
export interface Look {
  readonly thread: string;
  readonly focused: boolean;
  readonly interacted_at_ms: number;
}

export const BEAT_MS = 30_000;
const INTERACTION_MS = 15_000;

export class LookReporter {
  #said = "";
  #saidAt = 0;
  #touchedAt = 0;

  /** The person pressed, typed or scrolled. */
  touched(thread: string, focused: boolean, now: number): Look | null {
    this.#touchedAt = now;
    if (!focused || (this.#said === keyOf(thread, true) && now < this.#saidAt + INTERACTION_MS))
      return null;
    return this.#say(thread, true, now);
  }

  /** The thread or the focus changed, or a beat passed. A beat is not a sign of the person. */
  looks(thread: string, focused: boolean, now: number): Look | null {
    const changed = this.#said !== keyOf(thread, focused);
    if (!changed && (!focused || now < this.#saidAt + BEAT_MS)) return null;
    if (changed && focused) this.#touchedAt = now;
    return this.#say(thread, focused, now);
  }

  #say(thread: string, focused: boolean, now: number): Look {
    this.#said = keyOf(thread, focused);
    this.#saidAt = now;
    return { thread, focused, interacted_at_ms: this.#touchedAt };
  }
}

const keyOf = (thread: string, focused: boolean) => `${focused} ${thread}`;
