import { StackActions, useNavigation, type NavigationState } from "@react-navigation/native";
import { createContext, use } from "react";

import { resolveMobileSideThreadPresentation } from "@t3tools/client-runtime/side-thread";

import { useWorkspacePaneState } from "../layout/AdaptiveWorkspaceLayout";

export type ThreadInspectorMode = "route" | "files" | "agents" | "preview" | "hardware";

export type ThreadInspectorTarget = {
  readonly type: "thread";
  readonly environmentId: string;
  readonly threadId: string;
  /** Opened from the Agents inspector pane, so the preview header offers a Back button to Agents. */
  readonly fromAgents?: boolean;
};

/** The thread's own board, schematic, model or design panel. */
export type HardwareInspectorTarget = { readonly type: "hardware"; readonly view?: string };

/** What a thread's route asks to see beside it. */
export type InspectorTarget = ThreadInspectorTarget | HardwareInspectorTarget;

export const ThreadInspectorNavigationContext = createContext<
  ((target: ThreadInspectorTarget) => void) | null
>(null);

export function useOpenThreadInspector() {
  const navigation = useNavigation();
  const { fileInspector } = useWorkspacePaneState();
  const openInInspector = use(ThreadInspectorNavigationContext);
  return (
    source: { readonly environmentId: string; readonly threadId: string },
    target: ThreadInspectorTarget,
  ) => {
    const presentation = resolveMobileSideThreadPresentation({
      inspectorAvailable: fileInspector.supported,
    });
    if (presentation === "full-screen") return false;
    if (openInInspector) openInInspector(target);
    else {
      if (!isNearestThreadRoute(navigation.getState(), source)) return false;
      navigation.dispatch(
        StackActions.popTo("Thread", { ...source, inspector: target }, { merge: true }),
      );
    }
    return true;
  };
}

/** Shows `inspector` beside its thread when that is the nearest one on the stack; false otherwise. */
export function useShowBesideThread() {
  const navigation = useNavigation();
  return (
    thread: { readonly environmentId: string; readonly threadId: string },
    inspector: HardwareInspectorTarget,
  ) => {
    if (!isNearestThreadRoute(navigation.getState(), thread)) return false;
    navigation.dispatch(StackActions.popTo("Thread", { ...thread, inspector }, { merge: true }));
    return true;
  };
}

/** A file opened from a thread preview belongs to the split already under the file stack. */
export function fileReturnToThreadAction(
  state: NavigationState | undefined,
  thread: { readonly environmentId: string; readonly threadId: string },
) {
  if (state) {
    let index = state.index;
    while (state.routes[index]?.name === "ThreadFile") index--;
    const host = state.routes[index];
    if (host?.name === "Thread" && index < state.index) {
      const { inspector } = (host.params ?? {}) as { inspector?: InspectorTarget };
      if (
        inspector?.type === "thread" &&
        inspector.environmentId === thread.environmentId &&
        inspector.threadId === thread.threadId
      ) {
        // Not `pop`: the file screen's text-selection guard re-dispatches only non-back actions.
        return StackActions.popTo("Thread", undefined, { merge: true });
      }
    }
  }
  return StackActions.replace("Thread", thread);
}

/** Closes the screens above `thread`, or opens it when the nearest thread route is another one. */
export function useReturnToThread() {
  const navigation = useNavigation();
  return (thread: { readonly environmentId: string; readonly threadId: string }) =>
    navigation.dispatch(
      isNearestThreadRoute(navigation.getState(), thread)
        ? StackActions.popTo("Thread", thread, { merge: true })
        : StackActions.replace("Thread", thread),
    );
}

// `Thread` has no `getId`, so `popTo("Thread")` lands on the nearest one whatever thread it shows.
function isNearestThreadRoute(
  state:
    | { readonly routes: ReadonlyArray<{ readonly name: string; readonly params?: object }> }
    | undefined,
  thread: { readonly environmentId: string; readonly threadId: string },
) {
  const params = state?.routes.findLast((route) => route.name === "Thread")?.params;
  return (
    params !== undefined &&
    "environmentId" in params &&
    params.environmentId === thread.environmentId &&
    "threadId" in params &&
    params.threadId === thread.threadId
  );
}
