import type { RunId, ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect, useRef } from "react";
import { useDiffPanelStore } from "../diffPanelStore";
import { useRightPanelStore } from "../rightPanelStore";
import type { TurnDiffSummary } from "../types";
import {
  observeProactivePanelUserChoice,
  resolveProactiveTurnDiffAction,
  shouldOpenProactiveTurnDiff,
} from "../components/ChatView.logic";

/**
 * Opens the right panel on the diff of a turn that just completed. A panel the user opened or
 * closed since wins; see observeProactivePanelUserChoice.
 */
export function useProactivePanels(input: {
  // Null for drafts and while the thread is unavailable.
  readonly threadRef: ScopedThreadRef | null;
  readonly enabled: boolean;
  readonly settingsHydrated: boolean;
  readonly threadDetailLoading: boolean;
  readonly runningTurnId: RunId | null;
  readonly latestRun: { readonly runId: RunId; readonly status: string } | null;
  readonly latestRunSettled: boolean;
  readonly turnDiffSummaries: ReadonlyArray<TurnDiffSummary>;
  readonly isGitRepo: boolean | undefined;
  readonly hasActiveSubagents: boolean;
  readonly onDiffPanelOpen: (() => void) | undefined;
}) {
  const {
    threadRef,
    enabled,
    settingsHydrated,
    threadDetailLoading,
    runningTurnId,
    latestRun,
    latestRunSettled,
    turnDiffSummaries,
    isGitRepo,
    hasActiveSubagents,
    onDiffPanelOpen,
  } = input;
  const observationRef = useRef<ReturnType<typeof observeProactivePanelUserChoice> | null>(null);
  const threadKey = threadRef ? scopedThreadKey(threadRef) : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the diff in the right panel store as runs complete
  useEffect(() => {
    if (threadKey === null || threadRef === null) {
      observationRef.current = null;
      return;
    }
    const panels = useRightPanelStore.getState();
    const observation = observeProactivePanelUserChoice(observationRef.current, {
      threadKey,
      runningTurnId,
      userActionRevision: panels.getUserActionRevision(threadRef),
    });
    observationRef.current = observation;
    if (!settingsHydrated || threadDetailLoading) return;

    const settledTurnId = latestRunSettled ? (latestRun?.runId ?? null) : null;
    const completedTurnId =
      enabled &&
      shouldOpenProactiveTurnDiff({
        previousRunningTurnId: observation.runningTurnId,
        runningTurnId,
        settledTurnId,
        turnCompleted: latestRun?.status === "completed",
      })
        ? settledTurnId
        : null;
    const action =
      completedTurnId === null
        ? "ignore"
        : hasActiveSubagents
          ? "defer"
          : resolveProactiveTurnDiffAction({
              checkpoint: turnDiffSummaries.find((entry) => entry.runId === completedTurnId),
              isGitRepo,
            });
    observationRef.current = {
      ...observation,
      // Stay eligible while the subagents, the checkpoint or the repository load.
      runningTurnId: action === "defer" ? observation.runningTurnId : runningTurnId,
    };
    if (action !== "open" || completedTurnId === null) return;
    const opened = panels.openProactive(
      threadRef,
      { kind: "diff", turnId: completedTurnId },
      observation.userActionRevision,
    );
    if (!opened) return;
    useDiffPanelStore.getState().selectDefaultScope(threadRef);
    onDiffPanelOpen?.();
  }, [
    enabled,
    hasActiveSubagents,
    isGitRepo,
    latestRun?.runId,
    latestRun?.status,
    latestRunSettled,
    onDiffPanelOpen,
    runningTurnId,
    settingsHydrated,
    threadDetailLoading,
    threadKey,
    threadRef,
    turnDiffSummaries,
  ]);
}
