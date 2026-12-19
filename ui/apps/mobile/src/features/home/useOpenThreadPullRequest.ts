import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useGT, select } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { changeRequestTermKind } from "../../lib/changeRequestTerm";
import { useOpenPullRequest } from "../../native/useOpenPullRequest";
import type { ThreadPrPresentation } from "../../state/thread-pr-presentation";

/** Called once per thread list so virtualized rows share one stable handler. */
export function useOpenThreadPullRequest() {
  const gt = useGT();
  const openPullRequest = useOpenPullRequest();
  return (_thread: EnvironmentThreadShell, pr: ThreadPrPresentation) => {
    void openPullRequest(pr.url).then((opened) => {
      if (!opened)
        Dialog.alert(
          gt`${select(
            { term: changeRequestTermKind(pr.changeRequest) },
            {
              mr: "Unable to open MR",
              cr: "Unable to open change request",
              other: "Unable to open PR",
            },
          )}`,
          gt`${select(
            { term: changeRequestTermKind(pr.changeRequest) },
            {
              mr: "The merge request could not be opened.",
              cr: "The change request could not be opened.",
              other: "The pull request could not be opened.",
            },
          )}`,
        );
    });
  };
}
