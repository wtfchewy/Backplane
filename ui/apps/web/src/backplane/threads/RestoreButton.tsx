/** A message's Restore: puts the project's files back as they were before the turn it started. */
import { ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { HistoryIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { toastManager } from "~/components/ui/toast";
import { readLocalApi } from "~/localApi";

import { RESTORE_TIMEOUT_MS } from "@t3tools/backplane/threadPanels";
import { useLiveHub } from "../viewers/useHardwareViews";
import { showRefusal } from "./failed";
import { useHubEntry } from "./useHubEntry";

export function RestoreButton(props: {
  readonly thread: ThreadId;
  readonly message: string;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  const hub = useLiveHub();
  const point = useHubEntry(props.thread, props.message)?.restore;
  const [running, setRunning] = useState(false);
  if (!point || !hub || hub.pairedBrowser) return null;
  const restore = async () => {
    const confirmed = await readLocalApi()?.dialogs.confirm(
      [gt`Restore the files to before this message?`, point.info].join("\n"),
      { variant: "destructive" },
    );
    if (!confirmed) return;
    setRunning(true);
    await hub
      .call(
        "thread.restore",
        { thread: props.thread, turn: point.turn, commit: point.commit },
        RESTORE_TIMEOUT_MS,
      )
      .then(
        () => toastManager.add({ type: "success", title: gt`Files restored` }),
        showRefusal(gt`Could not restore the files`),
      );
    setRunning(false);
  };
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={props.disabled || running}
          onClick={() => void restore()}
          aria-label={gt`Restore files to before this message`}
        />
      }
      label={gt`Restore files to before this`}
    >
      <HistoryIcon className="size-3" />
    </SharedTooltipTrigger>
  );
}
