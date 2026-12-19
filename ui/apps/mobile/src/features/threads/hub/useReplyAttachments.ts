import { replyAttachments } from "@t3tools/backplane/attachments";
import type { ChatAttachment, EnvironmentId } from "@t3tools/contracts";
import { useEffect, useState } from "react";

import { useHub } from "../../settings/hub/useHub";
import { useHubEntry } from "./useHubEntry";

const NONE: ReadonlyArray<ChatAttachment> = [];

/** The pictures and files an agent's reply names, to show under its text. */
export function useReplyAttachments(
  environmentId: EnvironmentId,
  thread: string,
  message: string,
): ReadonlyArray<ChatAttachment> {
  const hub = useHub(environmentId);
  const entry = useHubEntry(environmentId, thread, message);
  const [found, setFound] = useState(NONE);
  const wanted =
    entry && !entry.live && (entry.images?.length || entry.files?.length) ? entry : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub which of the named pictures it has
  useEffect(() => {
    if (!hub || !wanted) return;
    let current = true;
    void replyAttachments(hub, wanted).then((attachments) => {
      if (current) setFound(attachments);
    });
    return () => {
      current = false;
    };
  }, [hub, wanted]);
  return wanted ? found : NONE;
}
