import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  type EnvironmentId,
  type OrchestrationMessageContext,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { openCommandPalette } from "~/commandPaletteBus";
import { toastManager } from "~/components/ui/toast";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { waitForProject } from "~/state/entities";
import { addProject } from "@t3tools/backplane/commands";
import { liveHub, liveHubStore } from "@t3tools/backplane/connection";
import {
  closeAnswer,
  commandIn,
  makesProject,
  openSecret,
  putAnswer,
  runCommand,
  sideQuestion,
} from "@t3tools/backplane/composerRun";
import { roomOfThread } from "@t3tools/backplane/crew";
import { openCloneDialog } from "../projects/cloneDialogStore";
import { showRefusal } from "../threads/failed";

/** The hub's command a draft is, if it is one. */
export const hubCommandIn = (draft: string) => commandIn(liveHub()?.commands ?? [], draft);

export interface HubCommandRun {
  readonly command: string;
  /** Null for a draft of a thread the hub does not have yet. */
  readonly thread: string | null;
  readonly environmentId: EnvironmentId;
  readonly message: { readonly text: string; readonly context?: OrchestrationMessageContext };
  /** Puts the words back, for a command the hub refused. */
  readonly restoreDraft: () => void;
  readonly setDraft: (text: string) => void;
}

/** Runs a command of the hub, and does what its answer asks of the app. */
export function useHubCommand() {
  const gt = useGT();
  const navigate = useNavigate();
  const openThread = useNewThreadHandler();

  const addFolder = async (environmentId: EnvironmentId, path: string) => {
    const store = liveHubStore();
    if (!store) return;
    const project = await addProject(store, path);
    const ref = scopeProjectRef(environmentId, ProjectId.make(project.id));
    await waitForProject(ref);
    await openThread(ref);
  };

  return async (run: HubCommandRun): Promise<void> => {
    const { command, thread, environmentId, message, restoreDraft, setDraft } = run;
    const refuse = (title: string) => {
      restoreDraft();
      toastManager.add({ type: "warning", title });
    };
    if (thread !== null && roomOfThread(thread) !== null)
      return refuse(gt`${{ command }} does not work in a room`);
    if (thread === null && !makesProject(command))
      return refuse(gt`Send a message first, then use ${{ command }}`);

    // The card shows while the model writes, so it has to be there before the answer can be.
    const question = sideQuestion(command, message.text);
    if (thread !== null && question) putAnswer(thread, { q: question, a: null });
    let result;
    try {
      const store = liveHubStore();
      if (!store) throw new Error(gt`Not connected to the hub.`);
      result = await runCommand(store, thread ?? "", message);
    } catch (error) {
      if (thread !== null && question) closeAnswer(thread);
      restoreDraft();
      showRefusal(gt`${{ command }} did not run`)(error);
      return;
    }
    switch (result.kind) {
      case "btw":
        if (thread !== null) putAnswer(thread, { q: result.q, a: result.a ?? null });
        return;
      case "secret":
        if (thread !== null) openSecret(thread, result.name);
        return;
      case "edit":
        setDraft(result.text);
        return;
      case "give":
        toastManager.add({ type: "success", title: gt`Conversation handed over` });
        return;
      case "intent":
        toastManager.add({ type: "success", title: gt`Project intent saved` });
        return;
      case "settle":
        return;
      case "project":
        openCommandPalette({ open: "add-project" });
        return;
      case "clone":
        openCloneDialog({ repo: result.repo, firstMessage: result.text });
        return;
      case "made":
        if (result.note) toastManager.add({ type: "warning", title: result.note });
        await navigate({
          to: "/$environmentId/$threadId",
          params: { environmentId, threadId: ThreadId.make(result.thread) },
        });
        return;
      case "exists": {
        const { path, error } = result;
        toastManager.add({
          type: "warning",
          title: error,
          actionProps: {
            children: gt`Add it as it is`,
            onClick: () =>
              void addFolder(environmentId, path).catch(showRefusal(gt`The project was not added`)),
          },
        });
      }
    }
  };
}
