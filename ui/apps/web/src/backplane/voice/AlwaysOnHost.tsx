import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId } from "@t3tools/contracts";
import { useParams } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useEffect } from "react";

import { toastManager } from "~/components/ui/toast";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useStableCallback } from "~/hooks/useStableCallback";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { sendMessage } from "@t3tools/backplane/commands";
import { liveHubStore } from "@t3tools/backplane/connection";
import { roomOfThread } from "@t3tools/backplane/crew";
import { showRefusal } from "../threads/failed";
import { useLiveHub } from "../viewers/useHardwareViews";
import { AlwaysOnListener, alwaysOnListener, type SpokenMessage } from "./alwaysOn";

/** How long a message sent by voice can be taken back. */
const UNDO_MS = 6_000;

/** Runs always-on dictation while it is on in Settings, in whichever thread is open. */
export function AlwaysOnHost() {
  const gt = useGT();
  const hub = useLiveHub();
  const environmentId = usePrimaryEnvironmentId();
  const open = useParams({ strict: false, select: ({ threadId }) => threadId ?? "" });
  // A room takes posts by name, not dictation.
  const thread = open && roomOfThread(open) === null ? open : "";
  const readThread = useStableCallback(() => thread);

  const undo = (message: SpokenMessage) => {
    const { id, text, thread: from } = message;
    for (const [action, value] of [
      ["voice-undo", id],
      ["voice-undid", ""],
    ]) {
      void hub?.call("voice.act", { thread: from, action, value, draft: "" }).catch(() => {});
    }
    if (environmentId === null) return;
    const ref = scopeThreadRef(environmentId, ThreadId.make(from));
    const drafts = useComposerDraftStore.getState();
    const typed = drafts.getComposerDraft(ref)?.prompt ?? "";
    drafts.setPrompt(ref, typed ? `${typed}\n${text}` : text);
  };
  const send = useStableCallback((message: SpokenMessage) => {
    const store = liveHubStore();
    if (!store) return;
    void sendMessage(store, message.thread, message).then(
      () => {
        const toast = toastManager.add({
          type: "success",
          title: gt`Sent by voice`,
          description: message.text,
          timeout: UNDO_MS,
          actionProps: {
            children: gt`Undo`,
            onClick: () => {
              toastManager.close(toast);
              undo(message);
            },
          },
        });
      },
      showRefusal(gt`The message was not sent`),
    );
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the listener lives as long as the connection it records for
  useEffect(() => {
    // A browser on another device has its own microphone button; it never listens by itself.
    if (!hub?.has("voice") || hub.pairedBrowser) return;
    const listener = new AlwaysOnListener({ hub, thread: readThread, send });
    return () => listener.dispose();
  }, [hub, readThread, send]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the hub where the next message goes
  useEffect(() => alwaysOnListener()?.follow(), [thread]);
  return null;
}
