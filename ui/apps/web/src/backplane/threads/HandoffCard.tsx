/** Work another thread handed to this one: what was done, what it touched, and the way back. */
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  CircuitBoardIcon,
  CornerUpLeftIcon,
  FileIcon,
  GitBranchIcon,
  MessageSquareIcon,
  MessageSquareQuoteIcon,
} from "lucide-react";

import ChatMarkdown from "~/components/ChatMarkdown";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import type { HubHandoff } from "@t3tools/backplane/hub";
import { useOpenHubLink } from "../links";

const REF_ICONS = {
  thread: MessageSquareIcon,
  message: MessageSquareQuoteIcon,
  board: CircuitBoardIcon,
} as const;

export function HandoffCard(props: {
  readonly handoff: HubHandoff;
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  const gt = useGT();
  const { handoff } = props;
  const open = useOpenHubLink(props.environmentId, props.thread);
  const changes =
    handoff.git_status === "applied"
      ? gt`Changes applied`
      : handoff.git_status === "saved_patch"
        ? gt`Changes saved as a patch`
        : "";
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <div className="flex min-h-6 flex-wrap items-center gap-2">
        <Button
          size="xs"
          variant="ghost-muted"
          className="-ms-2 min-w-0 max-w-full"
          disabled={!handoff.from}
          onClick={() => open(`backplane://thread/${handoff.from}`)}
        >
          <CornerUpLeftIcon />
          <span className="truncate">
            {handoff.from_machine
              ? gt`Moved from ${{ machine: handoff.from_machine }}: ${{ title: handoff.title }}`
              : gt`Handed over from ${{ title: handoff.title }}`}
          </span>
        </Button>
        {handoff.git_branch ? (
          <Badge size="sm" variant="outline">
            <GitBranchIcon />
            {handoff.git_branch}
          </Badge>
        ) : null}
        {changes ? (
          <Badge size="sm" variant="outline">
            {changes}
          </Badge>
        ) : null}
      </div>
      <ChatMarkdown className="text-sm" text={handoff.summary} cwd={undefined} />
      {handoff.note ? (
        <p className="border-border border-s-2 ps-3 text-muted-foreground text-sm">
          {handoff.note}
        </p>
      ) : null}
      {handoff.patch_path ? (
        <p className="break-all font-mono text-muted-foreground text-xs">{handoff.patch_path}</p>
      ) : null}
      {handoff.refs && handoff.refs.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {handoff.refs.map((ref, index) => {
            const Icon = REF_ICONS[ref.kind as keyof typeof REF_ICONS] ?? FileIcon;
            return (
              <Button
                key={`${index}:${ref.url}`}
                size="xs"
                variant="outline"
                className="max-w-64 min-w-0"
                title={ref.label}
                onClick={() => open(ref.url, handoff.from)}
              >
                <Icon />
                <span className="truncate">{ref.label}</span>
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
