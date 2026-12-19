import { useIsFocused } from "@react-navigation/native";
import { use } from "react";

import { NativeWorkspaceTabActivityContext } from "./v5-workspace-context";

/**
 * Whether this copy of the page is the one on screen. Every tab keeps its own copy of the open page
 * and all of them are focused, so what only one may hold (the hub's drawing slot) goes by this.
 */
export function useShownHere(): boolean {
  const tabActive = use(NativeWorkspaceTabActivityContext)?.active ?? true;
  return useIsFocused() && tabActive;
}
