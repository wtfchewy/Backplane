/**
 * What stands beside a hardware view: its layers, comments, versions. The view has the workspace's
 * inspector for them when it fills the page. Shown beside the chat, it is in that inspector itself,
 * so they open under it.
 */
import { createContext, useState } from "react";
import { View } from "react-native";

import { usePaneRole } from "../../components/ui/Pane";
import {
  Inspector,
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../layout/AdaptiveWorkspaceLayout";
import type { InspectorContent } from "../layout/inspector-panes";

/** Closes the drawer a side pane is in; null where the pane has a bar of its own. */
export const DrawerCloseContext = createContext<(() => void) | null>(null);

export interface BesideControls {
  readonly showing: boolean;
  readonly show: () => void;
  readonly hide: () => void;
  readonly inDrawer: boolean;
}

export function useBeside(): BesideControls {
  const inDrawer = usePaneRole() === "inspector";
  const [open, setOpen] = useState(false);
  const { showInspector, toggleAuxiliaryPane } = useAdaptiveWorkspaceLayout();
  const { panes, fileInspector } = useWorkspacePaneState();
  if (inDrawer) {
    return { inDrawer, showing: open, show: () => setOpen(true), hide: () => setOpen(false) };
  }
  return {
    inDrawer,
    showing: fileInspector.supported && panes.auxiliaryPaneVisible,
    show: showInspector,
    hide: toggleAuxiliaryPane,
  };
}

/** Goes after the view's own content. */
export function Beside(props: {
  readonly controls: BesideControls;
  readonly content: InspectorContent;
}) {
  const { controls, content } = props;
  if (!controls.inDrawer) return <Inspector content={content} />;
  if (!controls.showing) return null;
  return (
    <View className="h-[46%] shrink-0 border-t border-border bg-sheet">
      <DrawerCloseContext value={controls.hide}>
        {content.panes.find((pane) => pane.key === content.active)?.render()}
      </DrawerCloseContext>
    </View>
  );
}
