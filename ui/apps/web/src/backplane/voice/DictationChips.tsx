/** Over the composer after a dictation: what was corrected, and a word the hub is unsure of. */
import { useGT } from "gt-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { liveHub } from "@t3tools/backplane/connection";
import { showRefusal } from "../threads/failed";
import {
  dictationView,
  pressDictation,
  watchDictationViews,
  type DictationButton,
} from "@t3tools/backplane/voice/dictationView";

export function DictationChips({
  draft,
  readText,
  onText,
}: {
  readonly draft: string;
  readonly readText: () => string;
  readonly onText: (text: string) => void;
}) {
  const gt = useGT();
  const view = useSyncExternalStore(watchDictationViews, () => dictationView(draft));
  const [typed, setTyped] = useState<string | null>(null);
  if (!view) return null;
  const field = view.ask?.field;
  const press = (button: DictationButton) => {
    const hub = liveHub();
    if (!hub) return;
    void pressDictation({
      hub,
      draft,
      button,
      typed: typed ?? field?.value ?? "",
      text: readText(),
      onText,
    }).then(() => setTyped(null), showRefusal(gt`The word did not change`));
  };
  const chip = (button: DictationButton) => (
    <Button
      key={`${button.action}:${button.value}`}
      type="button"
      size="xs"
      variant={button.primary ? "outline" : "ghost-muted"}
      title={button.tip}
      onClick={() => press(button)}
    >
      {button.label}
    </Button>
  );
  return (
    <div
      data-dictation-chips="true"
      className="flex flex-wrap items-center gap-1 px-3 pb-1.5 text-xs text-muted-foreground"
    >
      {view.fixes.map(chip)}
      {view.ask ? (
        <>
          <span className="px-1">{view.ask.text}</span>
          {field ? (
            <Input
              aria-label={field.hint}
              size="sm"
              className="h-7 w-44"
              value={typed ?? field.value}
              onChange={(event) => setTyped(event.target.value)}
            />
          ) : null}
          {view.ask.buttons.map(chip)}
        </>
      ) : null}
    </div>
  );
}
