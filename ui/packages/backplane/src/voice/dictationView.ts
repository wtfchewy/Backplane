/** What the hub asks about words it heard: corrections that can be undone, and a word it is unsure of. */
import type { HubConnection, HubVoiceFrame } from "../hub.ts";

export interface DictationButton {
  readonly label: string;
  readonly action: string;
  readonly value: string;
  readonly tip?: string;
  readonly primary?: boolean;
}

export interface DictationView {
  readonly on: boolean;
  readonly note: string;
  readonly bad: boolean;
  readonly fixes: ReadonlyArray<DictationButton>;
  readonly ask: {
    readonly text: string;
    readonly field?: { readonly name: string; readonly hint: string; readonly value: string };
    readonly buttons: ReadonlyArray<DictationButton>;
  } | null;
}

let views: ReadonlyMap<string, DictationView> = new Map();
const listeners = new Set<() => void>();

export const watchDictationViews = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const dictationView = (draft: string): DictationView | undefined => views.get(draft);

export function showDictation(draft: string, view: DictationView): void {
  const next = new Map(views);
  if (view.fixes.length > 0 || view.ask !== null) next.set(draft, view);
  else next.delete(draft);
  views = next;
  for (const listener of listeners) listener();
}

/** The message was sent: there is nothing left to correct. */
export function clearDictation(hub: HubConnection | undefined, draft: string): void {
  if (!views.has(draft)) return;
  showDictation(draft, { on: false, note: "", bad: false, fixes: [], ask: null });
  void hub
    ?.call("voice.act", { thread: draft, action: "voice-clear", value: "", draft: "" })
    .catch(() => undefined);
}

/** Presses one button of a dictation. The changed draft comes as a frame, before the new view. */
export async function pressDictation(input: {
  readonly hub: HubConnection;
  readonly draft: string;
  readonly button: DictationButton;
  /** What is in the field of the question. */
  readonly typed: string;
  readonly text: string;
  readonly onText: (text: string) => void;
}): Promise<void> {
  const { hub, draft, button } = input;
  const stop = hub.onVoice((frame: HubVoiceFrame) => {
    if (frame.thread !== draft) return;
    if (frame.ev === "draft" && typeof frame.text === "string") input.onText(frame.text);
    if (frame.ev === "view") showDictation(draft, frame.view as DictationView);
  });
  try {
    await hub.call("voice.act", {
      thread: draft,
      action: button.action,
      value: button.action === "voice-fixed" ? input.typed : button.value,
      draft: input.text,
    });
  } finally {
    stop();
  }
}
