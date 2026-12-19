import { MicIcon, MicOffIcon } from "lucide-react";
import { T } from "gt-react";

import { Button } from "~/components/ui/button";
import { alwaysOnListener, useAlwaysOn } from "./alwaysOn";

/** Over the composer while always-on dictation is turned on: what it hears, and its off switch. */
export function AlwaysOnPill() {
  const { wanted, here, live, paused, note, words, sending } = useAlwaysOn();
  if (!wanted) return null;
  return (
    <div
      role="status"
      className="flex min-h-7 items-center gap-2 px-3 pt-2 pb-0.5 text-muted-foreground text-xs"
    >
      {here && live ? (
        <MicIcon aria-hidden className="size-3.5 shrink-0 text-success-foreground" />
      ) : (
        <MicOffIcon aria-hidden className="size-3.5 shrink-0" />
      )}
      <span className="min-w-0 flex-1 truncate">
        {words ? (
          <span className="text-foreground">{words}</span>
        ) : note ? (
          note
        ) : !here ? (
          <T>Not listening</T>
        ) : paused ? (
          <T>Paused</T>
        ) : live ? (
          <T>Listening</T>
        ) : (
          <T>Starting…</T>
        )}
      </span>
      {sending ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => alwaysOnListener()?.keepTalking()}
        >
          <T>Keep talking</T>
        </Button>
      ) : null}
      <Button
        type="button"
        size="xs"
        variant="ghost-muted"
        onClick={() => void (here ? alwaysOnListener()?.mute() : alwaysOnListener()?.listen())}
      >
        {here ? <T>Stop</T> : <T>Listen</T>}
      </Button>
    </div>
  );
}
