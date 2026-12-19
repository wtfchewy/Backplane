import { roomOfThread } from "@t3tools/backplane/crew";

import { useSelectedThreadWorktreePath } from "./use-thread-detail";
import { useThreadSelection } from "./use-thread-selection";
import { resolvePreferredThreadWorktreePath } from "../features/terminal/terminalLaunchContext";

export function useSelectedThreadWorktree() {
  const { selectedThread, selectedThreadProject } = useThreadSelection();
  const detailWorktreePath = useSelectedThreadWorktreePath();

  const selectedThreadWorktreePath = resolvePreferredThreadWorktreePath({
    threadShellWorktreePath: selectedThread?.worktreePath ?? null,
    threadDetailWorktreePath: detailWorktreePath,
  });

  return {
    selectedThreadWorktreePath,
    // A room has no folder; its project's is only a name.
    selectedThreadCwd:
      roomOfThread(selectedThread?.id) === null
        ? (selectedThreadWorktreePath ?? selectedThreadProject?.workspaceRoot ?? null)
        : null,
  };
}
