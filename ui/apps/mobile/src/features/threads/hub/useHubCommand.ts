/** The composer's own commands (`/btw`, `/secret`, `/project` …): the hub runs them. */
import { StackActions, useNavigation } from "@react-navigation/native";
import { addProject } from "@t3tools/backplane/commands";
import {
  closeAnswer,
  commandIn,
  makesProject,
  openSecret,
  putAnswer,
  runCommand,
  sideQuestion,
} from "@t3tools/backplane/composerRun";
import { liveHub, liveHubStore } from "@t3tools/backplane/connection";
import { roomOfThread } from "@t3tools/backplane/crew";
import { ThreadId, type EnvironmentId, type OrchestrationMessageContext } from "@t3tools/contracts";
import { useGT } from "gt-react-native";

import * as Dialog from "../../../components/ui/Dialog";
import { showRefusal } from "./refused";

/** The hub's command a draft is, if it is one. */
export const hubCommandIn = (environmentId: EnvironmentId, draft: string) =>
  commandIn(liveHub(environmentId)?.commands ?? [], draft);

export interface HubCommandRun {
  readonly command: string;
  /** Null for a draft of a thread the hub does not have yet. */
  readonly thread: string | null;
  readonly environmentId: EnvironmentId;
  readonly message: { readonly text: string; readonly context?: OrchestrationMessageContext };
  /** Puts words in the draft, which the command emptied. */
  readonly setDraft: (text: string) => void;
}

export function useHubCommand() {
  const gt = useGT();
  const navigation = useNavigation();

  return async (run: HubCommandRun): Promise<void> => {
    const { command, thread, environmentId, message, setDraft } = run;
    const restore = () => setDraft(message.text);
    const refuse = (title: string) => {
      restore();
      Dialog.alert(title);
    };
    if (thread !== null && roomOfThread(thread) !== null) {
      return refuse(gt`${{ command }} does not work in a room`);
    }
    if (thread === null && !makesProject(command)) {
      return refuse(gt`Send a message first, then use ${{ command }}`);
    }
    const store = liveHubStore(environmentId);
    if (!store) return refuse(gt`Not connected to the hub.`);

    // The card shows while the model writes, so it has to be there before the answer can be.
    const question = sideQuestion(command, message.text);
    if (thread !== null && question) putAnswer(thread, { q: question, a: null });
    const into = thread ?? "";
    let result;
    try {
      result = await runCommand(store, into, message);
    } catch (error) {
      if (thread !== null && question) closeAnswer(thread);
      restore();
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
        return setDraft(result.text);
      case "give":
        return Dialog.alert(gt`Conversation handed over`);
      case "intent":
        return Dialog.alert(gt`Project intent saved`);
      case "settle":
        return;
      case "project":
      case "clone":
        return navigation.navigate("AddProject", { environmentId });
      case "made":
        if (result.note) Dialog.alert(result.note);
        navigation.dispatch(
          StackActions.replace("Thread", {
            environmentId,
            threadId: ThreadId.make(result.thread),
          }),
        );
        return;
      case "exists": {
        const { path, error } = result;
        void Dialog.confirm({
          title: error,
          confirmText: gt`Add it as it is`,
          onConfirm: () =>
            void addProject(store, path).catch(showRefusal(gt`The project was not added`)),
        });
      }
    }
  };
}
