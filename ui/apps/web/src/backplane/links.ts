/** What a `backplane://` link in a message opens. The hub decides; this goes there. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { toastManager } from "~/components/ui/toast";
import { useRightPanelStore } from "~/rightPanelStore";
import { liveHub } from "@t3tools/backplane/connection";
import { resolveLink } from "@t3tools/backplane/links";
import { roomThreadId } from "@t3tools/backplane/crew";
import { reason } from "@t3tools/backplane/rpc";
import { hubSettingsPath } from "./settings/paths";

export function useOpenHubLink(environmentId: EnvironmentId | null, thread: string | null) {
  const gt = useGT();
  const navigate = useNavigate();
  /** `from` is the thread the link was written in, when it is not the one on screen. */
  return (url: string, from = thread): void => {
    const hub = liveHub();
    if (!hub || environmentId === null) return;
    const refuse = (description: string) =>
      toastManager.add({ type: "error", title: gt`This link does not open`, description });
    const openThread = (id: string) =>
      void navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId, threadId: ThreadId.make(id) },
      });
    void resolveLink(hub, url, from).then(
      (found) => {
        switch (found.kind) {
          case "thread":
            return found.thread && openThread(found.thread);
          case "room":
            return found.room && openThread(roomThreadId(found.room));
          case "project":
            return (
              found.project &&
              void navigate({
                to: "/projects/$environmentId/$projectId",
                params: { environmentId, projectId: found.project },
              })
            );
          case "settings":
            return void navigate({ to: hubSettingsPath(found.page ?? "") });
          case "file": {
            const on = found.thread || from;
            if (!on || !found.path) return refuse(found.note ?? "");
            if (on !== thread) openThread(on);
            const ref = scopeThreadRef(environmentId, ThreadId.make(on));
            return useRightPanelStore.getState().openFile(ref, found.path, found.line || undefined);
          }
          default:
            return refuse(found.note ?? "");
        }
      },
      (error: unknown) => refuse(reason(error)),
    );
  };
}
