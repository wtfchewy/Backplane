/** The thread this one came from, and the ones that came from it. */
import { useNavigate } from "@tanstack/react-router";
import type { OrchestrationV2ThreadShell, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { BotIcon, CornerLeftUpIcon, GitForkIcon } from "lucide-react";

import { ThreadDetailsControl } from "~/components/chat/ThreadDetailsControl";
import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { THREAD_DETAILS_PANEL_LABEL_CLASS } from "~/components/chat/threadDetailsPanelStyles";
import { cn } from "~/lib/utils";
import { useThreadRelationshipShells } from "~/state/entities";
import { relatedThreads } from "@t3tools/backplane/threadPanels";

export function RelatedSection({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const navigate = useNavigate();
  const { parent, children } = relatedThreads(
    threadRef.threadId,
    useThreadRelationshipShells(threadRef),
  );
  if (!parent && children.length === 0) return null;
  const row = (thread: OrchestrationV2ThreadShell, isParent: boolean) => {
    const Icon = isParent
      ? CornerLeftUpIcon
      : thread.lineage.relationshipToParent === "fork"
        ? GitForkIcon
        : BotIcon;
    return (
      <li key={thread.id}>
        <ThreadDetailsControl
          size="sm"
          variant="ghost"
          part="row"
          onClick={() =>
            void navigate({
              to: "/$environmentId/$threadId",
              params: { environmentId: threadRef.environmentId, threadId: thread.id },
            })
          }
        >
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span
            className={cn("min-w-0 flex-1 truncate text-left", THREAD_DETAILS_PANEL_LABEL_CLASS)}
          >
            {thread.title}
          </span>
          {thread.status === "running" ? (
            <span className="shrink-0 text-xs text-muted-foreground">{gt`Working`}</span>
          ) : null}
        </ThreadDetailsControl>
      </li>
    );
  };
  return (
    <ThreadDetailsSection headingId="thread-details-related-heading" title={gt`Related threads`}>
      <ul className="flex max-h-64 flex-col overflow-y-auto">
        {parent ? row(parent, true) : null}
        {children.map((thread) => row(thread, false))}
      </ul>
    </ThreadDetailsSection>
  );
}
