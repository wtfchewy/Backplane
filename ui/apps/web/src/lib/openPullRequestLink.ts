import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { msg, useMessages } from "gt-react";
import type { MouseEvent } from "react";

import { useOpenLink } from "../browser/useOpenLink";
import { stackedThreadToast, toastManager } from "../components/ui/toast";

/** Opens a pull request's page where the user's links open. Says whether the app showed it itself. */
export function useOpenPrLink(threadRef?: ScopedThreadRef) {
  const m = useMessages();
  const openLink = useOpenLink(threadRef);
  return (event: MouseEvent<HTMLElement>, prUrl: string, targetThreadRef?: ScopedThreadRef) => {
    if (event.button > 1) return false;
    event.stopPropagation();
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    const isAnchor =
      event.currentTarget instanceof HTMLAnchorElement && event.currentTarget.href.length > 0;
    // The browser handles a modified click on a real link.
    if ((modified || event.button === 1) && isAnchor) return false;
    event.preventDefault();
    void openLink(prUrl, { event, threadRef: targetThreadRef }).catch((error: unknown) => {
      console.error(error);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: m(msg("Unable to open pull request link")),
          description: thrownErrorMessage(error, m) ?? m(msg("An error occurred.")),
        }),
      );
    });
    return false;
  };
}
