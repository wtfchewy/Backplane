/** One subagent's own timeline: what it was asked, each step it took, and how it ended. */
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { cn } from "~/lib/utils";
import type { HubEntry } from "@t3tools/backplane/hub";
import { type SubagentView, watchSubagent } from "@t3tools/backplane/threadPanels";
import { useLiveHub } from "../viewers/useHardwareViews";
import { showRefusal } from "./failed";

function Step({ entry }: { readonly entry: HubEntry }) {
  if (entry.kind === "tool") {
    const { name, summary, state } = entry.tool ?? {};
    return (
      <div className="flex min-w-0 items-baseline gap-2 text-xs text-muted-foreground">
        <span
          className={cn(
            "shrink-0 font-medium",
            state === "failed" ? "text-destructive-foreground" : "text-foreground/80",
          )}
        >
          {name}
        </span>
        <span className="truncate font-mono">{summary || entry.text}</span>
      </div>
    );
  }
  if (entry.kind === "user") {
    return (
      <p className="rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap">{entry.text}</p>
    );
  }
  return (
    <div className="text-sm">
      <ChatMarkdown text={entry.text ?? ""} cwd={undefined} />
    </div>
  );
}

export function SubagentDialog(props: {
  readonly thread: string;
  readonly subagent: string;
  readonly onClose: () => void;
}) {
  const { thread, subagent, onClose } = props;
  const gt = useGT();
  const hub = useLiveHub();
  const [view, setView] = useState<SubagentView | null>(null);
  const [missing, setMissing] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the subagent on the hub while its dialog is open
  useEffect(() => {
    if (!hub) return;
    return watchSubagent(hub, thread, subagent, (next) => {
      setView(next);
      setMissing(next === null);
    });
  }, [hub, thread, subagent]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{view?.title ?? gt`Subagent`}</DialogTitle>
          <DialogDescription>
            {view ? [view.state, view.took, view.meta].filter(Boolean).join(" · ") : null}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex min-h-24 flex-col gap-3">
            {missing ? (
              <p className="text-sm text-muted-foreground">
                {gt`The hub no longer keeps this subagent's steps.`}
              </p>
            ) : null}
            {view && view.more > 0 ? (
              <p className="text-xs text-muted-foreground">
                {gt`${{ count: view.more }} earlier steps are not shown.`}
              </p>
            ) : null}
            {view?.entries.map((entry) => (
              <Step key={entry.id} entry={entry} />
            ))}
          </div>
        </DialogPanel>
        <DialogFooter>
          {view?.act && view.label ? (
            <Button
              variant="destructive-outline"
              onClick={() =>
                void hub
                  ?.call("work.act", { thread, act: view.act, value: view.value ?? "" })
                  .catch(showRefusal(gt`Could not stop this`))
              }
            >
              {view.label}
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            {gt`Close`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
