import { StackActions, useNavigation, useRoute, type Route } from "@react-navigation/native";
import { use } from "react";

import {
  ThreadInspectorNavigationContext,
  useOpenThreadInspector,
} from "./thread-inspector-navigation";

type ThreadTarget = { readonly environmentId: string; readonly threadId: string };

const isThread = (params: object | undefined, target: ThreadTarget) => {
  const shown = params as Partial<ThreadTarget> | undefined;
  return shown?.environmentId === target.environmentId && shown.threadId === target.threadId;
};

/** Beside the thread where the layout has an inspector, else over it; back to it when it is below. */
export function useOpenLinkedThread() {
  const navigation = useNavigation();
  const route = useRoute<Route<string, { environmentId?: string; threadId?: string }>>();
  const openInspector = useOpenThreadInspector();
  const openInInspector = use(ThreadInspectorNavigationContext);
  return (target: ThreadTarget) => {
    if (openInInspector) {
      openInInspector({ type: "thread", ...target });
      return;
    }
    const routes = navigation.getState()?.routes ?? [];
    if (isThread(routes.at(-1)?.params, target)) return;
    if (isThread(routes.at(-2)?.params, target)) {
      navigation.dispatch(StackActions.pop());
      return;
    }
    const { environmentId, threadId } = route.params ?? {};
    if (
      route.name === "Thread" &&
      environmentId &&
      threadId &&
      openInspector({ environmentId, threadId }, { type: "thread", ...target })
    )
      return;
    navigation.dispatch(StackActions.push("Thread", target));
  };
}
