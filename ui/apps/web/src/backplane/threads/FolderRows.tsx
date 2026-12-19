/** The branch a thread's folder is on, and what has changed there. */
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { part, plural, useGT } from "gt-react";
import { FileDiffIcon, GitBranchIcon } from "lucide-react";
import { useState } from "react";

import { ThreadDetailsControl } from "~/components/chat/ThreadDetailsControl";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "~/components/chat/threadDetailsPanelStyles";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { toastManager } from "~/components/ui/toast";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { vcsEnvironment } from "~/state/vcs";
import { changedCount, useDesignChanges } from "../viewers/designChanges";
import { useLiveHub } from "../viewers/useHardwareViews";
import { reason } from "@t3tools/backplane/rpc";
import { showRefusal } from "./failed";
import {
  type PushAction,
  PUSH_TIMEOUT_MS,
  pushFailure,
  pushOutcome,
} from "@t3tools/backplane/push";

interface Folder {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}

const useFolderStatus = ({ environmentId, cwd }: Folder) =>
  useEnvironmentQuery(vcsEnvironment.status({ environmentId, input: { cwd } })).data;

export function BranchRow(props: Folder) {
  const gt = useGT();
  const branch = useFolderStatus(props)?.refName;
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  if (!branch) return null;
  return (
    <SharedTooltipTrigger
      render={
        <ThreadDetailsControl
          size="xs"
          variant="ghost"
          part="row"
          aria-label={gt`Copy branch ${{ branch }}`}
          onClick={() => copyToClipboard(branch)}
        />
      }
      label={isCopied ? gt`Copied` : gt`Copy branch name`}
    >
      <GitBranchIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} aria-hidden />
      <span className={cn("min-w-0 truncate", THREAD_DETAILS_PANEL_LABEL_CLASS)}>{branch}</span>
    </SharedTooltipTrigger>
  );
}

/** How many files the thread changed: a board is one file of a hundred thousand lines. */
export function ChangesRow(
  props: Folder & { readonly thread: ThreadId | null; readonly onOpen: () => void },
) {
  const gt = useGT();
  const status = useFolderStatus(props);
  const designs = useDesignChanges(props.thread);
  if (!status?.isRepo) return null;
  const count = changedCount(status.workingTree.files, designs);
  return (
    <ThreadDetailsControl size="sm" variant="ghost" part="row" onClick={props.onOpen}>
      <FileDiffIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} aria-hidden />
      <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
        {gt`Changes`}
        <span className="ml-auto shrink-0 ps-2 text-muted-foreground tabular-nums">
          {count === 0
            ? gt`None`
            : gt`${plural({ count }, { one: part`${{ count }} file`, other: part`${{ count }} files` })}`}
        </span>
      </span>
    </ThreadDetailsControl>
  );
}

/** Commits what the thread's folder holds and pushes it, with a pull request when asked. */
export function PushRow({ environmentId, cwd, thread }: Folder & { readonly thread: ThreadId }) {
  const gt = useGT();
  const status = useFolderStatus({ environmentId, cwd });
  const hub = useLiveHub();
  const refreshStatus = useAtomCommand(vcsEnvironment.refreshStatus, { reportFailure: false });
  const [running, setRunning] = useState<PushAction | null>(null);
  if (!hub || hub.pairedBrowser || !status?.isRepo || !status.hasPrimaryRemote) return null;
  const showDone = (lines: string, pullRequest: string | null) => {
    toastManager.add({
      type: "success",
      title: pullRequest ? gt`Pull request ready` : gt`Pushed`,
      description: lines || undefined,
      ...(pullRequest
        ? {
            actionProps: {
              children: gt`Open`,
              onClick: () => window.open(pullRequest, "_blank", "noopener,noreferrer"),
            },
          }
        : {}),
    });
  };
  const run = async (action: PushAction) => {
    setRunning(action);
    try {
      const { text } = await hub.call<{ readonly text: string }>(
        "viewer.git",
        { thread, action },
        PUSH_TIMEOUT_MS,
      );
      const { lines, pullRequest } = pushOutcome(text);
      showDone(lines, pullRequest);
    } catch (error) {
      const failed = pushFailure(reason(error));
      if (failed.pullRequest) showDone("", failed.pullRequest);
      else {
        showRefusal(
          failed.step === "pr"
            ? gt`Pushed, but could not create the pull request`
            : failed.step === "commit"
              ? gt`Could not commit`
              : gt`Could not push`,
        )(failed.reason);
      }
    }
    setRunning(null);
    void refreshStatus({ environmentId, input: { cwd } });
  };
  const button = (action: PushAction, label: string) => (
    <Button
      size="xs"
      variant="outline"
      disabled={running !== null}
      onClick={() => void run(action)}
    >
      {running === action ? <Spinner className="size-3.5" /> : null}
      {label}
    </Button>
  );
  return (
    <div className="flex shrink-0 justify-end gap-1.5 border-border/60 border-t px-2 py-1.5">
      {button("commit_push", gt`Commit & push`)}
      {button("commit_push_pr", gt`Create PR`)}
    </div>
  );
}
