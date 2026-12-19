export interface VoiceEdit {
  readonly del: number;
  readonly ins: string;
  readonly adv: number;
  readonly back?: number;
}

export interface HeardText {
  readonly text: string;
  /** Where the next words go, in characters. */
  readonly mark: number;
}

export const NOTHING_HEARD: HeardText = { text: "", mark: 0 };

/** What the hub's `place::apply` does: rewrite what surrounds the mark, then move the mark. */
export function applyVoiceEdit(held: HeardText, edit: VoiceEdit): HeardText {
  const letters = Array.from(held.text);
  const mark = Math.min(held.mark, letters.length);
  const start = Math.max(0, mark - (edit.back ?? 0));
  const text =
    letters.slice(0, start).join("") + edit.ins + letters.slice(mark + edit.del).join("");
  return { text, mark: start + edit.adv };
}
