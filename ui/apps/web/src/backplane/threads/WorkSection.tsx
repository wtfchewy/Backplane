/** What a thread has running beside its turn: subagents, shells, watches and locks. */
import { useGT } from "gt-react";
import { useState } from "react";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { liveHub } from "@t3tools/backplane/connection";
import {
  isWorking,
  type ThreadWork,
  workNote,
  type WorkRow,
} from "@t3tools/backplane/threadPanels";
import { showRefusal } from "./failed";
import { SubagentDialog } from "./SubagentDialog";
import { useThreadPanel } from "./useThreadPanel";

export function WorkSection({ thread }: { readonly thread: string }) {
  const gt = useGT();
  const { value, refresh } = useThreadPanel<ThreadWork>("thread.work", thread);
  const [opened, setOpened] = useState<string | null>(null);
  const rows = value?.subs?.rows ?? [];
  if (rows.length === 0) return null;
  const press = (row: WorkRow) =>
    void liveHub()
      ?.call("work.act", { thread, act: row.act, value: row.value ?? "" })
      .then(refresh, showRefusal(gt`Could not stop this`));
  return (
    <ThreadDetailsSection headingId="thread-details-work-heading" title={gt`Background work`}>
      <ul className="flex max-h-64 flex-col overflow-y-auto">
        {rows.map((row, index) => {
          const text = (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-foreground/80">
                {row.title}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{workNote(row)}</span>
            </span>
          );
          const dot = (
            <span
              aria-hidden
              className={cn(
                "mt-1.5 size-2 shrink-0 self-start rounded-full",
                isWorking(row)
                  ? "bg-info"
                  : row.state === "failed"
                    ? "bg-destructive"
                    : "bg-muted-foreground/40",
              )}
            />
          );
          return (
            <li
              key={row.key || `${row.title}:${index}`}
              className="flex items-center gap-1 rounded-lg hover:bg-black/[0.035] dark:hover:bg-white/[0.08]"
            >
              {row.key && row.detail ? (
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  onClick={() => setOpened(row.key!)}
                >
                  {dot}
                  {text}
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5">
                  {dot}
                  {text}
                </div>
              )}
              {row.act && row.label ? (
                <Button
                  size="micro"
                  variant="ghost-muted"
                  className="mr-1.5 shrink-0"
                  onClick={() => press(row)}
                >
                  {row.label}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {opened ? (
        <SubagentDialog thread={thread} subagent={opened} onClose={() => setOpened(null)} />
      ) : null}
    </ThreadDetailsSection>
  );
}
