import { useNavigation } from "@react-navigation/native";
import type { HardwareView } from "@t3tools/backplane/views";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react-native";

import { AppBar } from "../../components/ui/AppBar";
import type { AppBarAction, AppBarProps } from "../../components/ui/AppBar.types";
import { usePaneRole } from "../../components/ui/Pane";
import {
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../layout/AdaptiveWorkspaceLayout";
import { useWorkspaceBackNavigation } from "../threads/useWorkspaceBackNavigation";
import { HARDWARE_VIEW_META } from "./hardwareViewMeta";
import { useHardwareMenuItems } from "./useHardwareViews";

export interface HardwarePageProps {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly view: HardwareView;
  readonly views: ReadonlyArray<HardwareView>;
  readonly onView: (view: HardwareView) => void;
}

/** The bar of every hardware view: its name, which opens the list of the others. */
export function HardwareBar({
  view,
  views,
  onView,
  environmentId,
  thread,
  ...bar
}: HardwarePageProps & Pick<AppBarProps, "actions" | "menus" | "search" | "subtitle">) {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const { panes } = useWorkspacePaneState();
  const { nativeInspectorWidth } = useAdaptiveWorkspaceLayout();
  const inPane = usePaneRole() === "inspector";
  const back = useWorkspaceBackNavigation();
  const items = useHardwareMenuItems(views, onView, view);
  const maximize: AppBarAction = {
    accessibilityLabel: gt`Full screen`,
    icon: "arrow.up.left.and.arrow.down.right",
    separateBackground: false,
    onPress: () =>
      navigation.navigate("ThreadHardware", { environmentId, threadId: thread, view, full: true }),
  };
  return (
    <AppBar
      {...bar}
      title={messages(HARDWARE_VIEW_META[view].label)}
      {...(views.length > 1
        ? {
            titleMenu: {
              items,
              paneWidth: inPane ? nativeInspectorWidth : panes.contentPaneWidth,
            },
          }
        : undefined)}
      hideBottomBorder
      {...(inPane
        ? { actions: [...(bar.actions ?? []), maximize] }
        : {
            onBack: back,
            ...(navigation.canGoBack()
              ? { backInSplitView: { accessibilityLabel: gt`Back`, icon: "chevron.left" as const } }
              : undefined),
          })}
    />
  );
}
