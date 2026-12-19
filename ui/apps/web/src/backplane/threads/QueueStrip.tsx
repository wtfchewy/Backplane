/** Messages that have not been sent yet, at the end of the conversation. */
import { useGT } from "gt-react";

import { Button } from "~/components/ui/button";
import type { useThreadQueue } from "./useThreadQueue";

export function QueueStrip({
  queue,
  disabled,
}: {
  readonly queue: ReturnType<typeof useThreadQueue>;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  return (
    <section
      aria-label={gt`Waiting to be sent`}
      data-thread-queue="true"
      className="relative mx-auto flex w-full max-w-(--chat-content-max-width) flex-col gap-3 pb-4"
    >
      <ol className="flex flex-col items-end gap-3">
        {queue.rows.map((row) => (
          <li key={row.msg} className="flex w-full flex-col items-end gap-1">
            {/* Dashed and unfilled: a turn that has not been sent yet. */}
            <div className="max-w-[80%] rounded-2xl border border-dashed border-muted-foreground/40 px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">
              {row.text}
            </div>
            <div className="flex items-center gap-0.5 pe-1 text-xs text-muted-foreground">
              <span className="px-1">{row.tag}</span>
              {row.buttons.map((button) => (
                <Button
                  key={button.action}
                  size="xs"
                  variant="ghost-muted"
                  disabled={disabled || queue.busy}
                  onClick={() => queue.press(button)}
                >
                  {button.label}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {queue.more ? (
        <p className="self-end pe-1 text-xs text-muted-foreground">{queue.more}</p>
      ) : null}
    </section>
  );
}
