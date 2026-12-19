/** What a person checks by eye before a board is made, kept in the project's `.backplane/checklist.md`. */
import { useGT } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Checkbox } from "~/components/ui/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Spinner } from "~/components/ui/spinner";

import { reason } from "@t3tools/backplane/rpc";
import { showRefusal } from "../threads/failed";
import { useLiveHub } from "../viewers/useHardwareViews";

interface Task {
  readonly text: string;
  readonly done: boolean;
  readonly group: string;
}

/** The hub runs its quick checks with the list. */
const READ_TIMEOUT_MS = 120_000;

export function Checklist({ thread }: { readonly thread: string }) {
  const gt = useGT();
  const hub = useLiveHub();
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState<ReadonlyArray<Task> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the list from the hub the first time it is opened
  useEffect(() => {
    if (!hub || !open) return;
    let current = true;
    void hub
      .call<{ readonly report: { readonly tasks: ReadonlyArray<Task> } }>(
        "review.page",
        { thread, page: "checks" },
        READ_TIMEOUT_MS,
      )
      .then(
        ({ report }) => current && setTasks(report.tasks),
        (error: unknown) => current && setProblem(reason(error)),
      );
    return () => {
      current = false;
    };
  }, [hub, open, thread]);
  const tick = (index: number) =>
    void hub
      ?.call<{ readonly ticked: { readonly tasks: ReadonlyArray<Task> } }>("review.tick", {
        thread,
        index,
      })
      .then(({ ticked }) => setTasks(ticked.tasks), showRefusal(gt`The checklist did not change`));
  const done = tasks?.filter((task) => task.done).length ?? 0;
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="shrink-0 border-border/60 border-b px-2 py-1"
    >
      <CollapsibleTrigger className="group flex w-full items-center gap-1.5 rounded-md px-1 py-1 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRightIcon
          aria-hidden
          className="size-3.5 text-muted-foreground transition-transform group-data-panel-open:rotate-90"
        />
        <span className="font-medium">{gt`Checklist`}</span>
        {tasks ? (
          <span className="text-muted-foreground tabular-nums">
            {gt`${{ done }} of ${{ total: tasks.length }}`}
          </span>
        ) : null}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="max-h-72 overflow-y-auto px-1 py-1">
          {problem ? (
            <p role="alert" className="text-destructive-foreground text-xs">
              {problem}
            </p>
          ) : tasks === null ? (
            <Spinner className="size-4 text-muted-foreground" />
          ) : (
            <ul>
              {tasks.map((task, index) => (
                <li key={`${index}:${task.text}`}>
                  {task.group && task.group !== tasks[index - 1]?.group ? (
                    <p className="pt-2 pb-1 text-muted-foreground text-xs">{task.group}</p>
                  ) : null}
                  <label className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 text-sm hover:bg-accent">
                    <Checkbox
                      className="mt-0.5"
                      checked={task.done}
                      onCheckedChange={() => tick(index)}
                    />
                    <span>{task.text}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
