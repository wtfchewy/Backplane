/** A message's Delete. The hub decides, and the message goes when the hub says it has. */
import { useGT } from "gt-react";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { readLocalApi } from "~/localApi";

import { roomOfThread } from "@t3tools/backplane/crew";
import { useLiveHub } from "../viewers/useHardwareViews";
import { canDelete } from "@t3tools/backplane/entries";
import { showRefusal } from "./failed";
import { useHubEntry } from "./useHubEntry";

export function DeleteMessageButton(props: { readonly thread: string; readonly message: string }) {
  const gt = useGT();
  const hub = useLiveHub();
  const entry = useHubEntry(props.thread, props.message);
  const [running, setRunning] = useState(false);
  const room = roomOfThread(props.thread);
  if (!hub?.has("delete") || !canDelete(room ?? props.thread, entry)) return null;
  const remove = async () => {
    const confirmed = await readLocalApi()?.dialogs.confirm(
      [gt`Delete this message?`, gt`This can't be undone.`].join("\n"),
      { variant: "destructive" },
    );
    if (!confirmed) return;
    setRunning(true);
    await (
      room === null
        ? hub.call("message.delete", { thread: props.thread, id: props.message })
        : hub.call("room.post.delete", { room, id: props.message })
    ).catch(showRefusal(gt`Could not delete the message`));
    setRunning(false);
  };
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={running}
          onClick={() => void remove()}
          aria-label={gt`Delete message`}
        />
      }
      label={gt`Delete message`}
    >
      <Trash2Icon className="size-3" />
    </SharedTooltipTrigger>
  );
}
