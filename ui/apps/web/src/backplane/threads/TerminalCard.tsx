/** A terminal the agent opened. Its screen is in the panel beside the chat. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { SquareTerminalIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import { adoptTerminal, commandEnd } from "@t3tools/backplane/terminals";
import { useThreadPanel } from "./useThreadPanel";

interface Terms {
  readonly terms: ReadonlyArray<{ readonly key: string; readonly state: string }>;
}

export function TerminalCard(props: {
  readonly id: string;
  readonly terminal: { readonly key: string; readonly title: string; readonly cmd: string };
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  const gt = useGT();
  const { terminal } = props;
  const { value } = useThreadPanel<Terms>("term.list", props.thread);
  const state = value?.terms.find(({ key }) => key === terminal.key)?.state ?? "";
  const end = commandEnd(state);
  const ends = {
    running: gt`Running`,
    finished: gt`Finished`,
    failed: gt`Failed`,
    stopped: gt`Stopped`,
  };
  const show = () => {
    const name = { threadId: props.thread, terminalId: `agent-${props.id}` };
    adoptTerminal(name, terminal.key);
    const ref = scopeThreadRef(props.environmentId, ThreadId.make(props.thread));
    useRightPanelStore.getState().openTerminal(ref, name.terminalId);
  };
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
      <SquareTerminalIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-sm">{terminal.title || gt`Terminal`}</span>
        {terminal.cmd ? (
          <span className="truncate font-mono text-muted-foreground text-xs" title={terminal.cmd}>
            {terminal.cmd}
          </span>
        ) : null}
      </div>
      {end ? (
        <span
          className={cn(
            "shrink-0 text-muted-foreground text-xs",
            end === "failed" && "text-destructive-foreground",
          )}
        >
          {ends[end]}
        </span>
      ) : null}
      <Button size="xs" variant="outline" onClick={show}>
        {gt`Open`}
      </Button>
    </div>
  );
}
