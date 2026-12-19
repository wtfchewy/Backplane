/** The hardware views of a thread, and the ways into them from other screens. */
import { useNavigation } from "@react-navigation/native";
import { roomOfThread } from "@t3tools/backplane/crew";
import {
  hardwareViewsOf,
  isDrawing,
  type HardwareSources,
  type HardwareView,
} from "@t3tools/backplane/views";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { msg, useMessages } from "gt-react-native";
import { useEffect, useMemo, useState } from "react";

import type { AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";
import { useQuietThreadShell } from "../../state/entities";
import { useWorkspacePaneState } from "../layout/AdaptiveWorkspaceLayout";
import { useHub } from "../settings/hub/useHub";
import { useShowBesideThread } from "../threads/thread-inspector-navigation";
import { HARDWARE_VIEW_META } from "./hardwareViewMeta";
import { drawingStore } from "./nativeDrawing";

/**
 * The views the thread's project has files for; null until the hub has said. They are asked for
 * again at a turn's end: an agent can make the first board of a project.
 */
export function useHardwareViews(
  environmentId: EnvironmentId,
  thread: string | null,
): ReadonlyArray<HardwareView> | null {
  const hub = useHub(environmentId);
  const ref = useMemo(
    () => (thread === null ? null : { environmentId, threadId: ThreadId.make(thread) }),
    [environmentId, thread],
  );
  const revision = useQuietThreadShell(ref)?.latestRun?.status ?? null;
  const [found, setFound] = useState<{
    readonly thread: string;
    readonly views: ReadonlyArray<HardwareView>;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub which views the project has when the thread, its files or the connection change
  useEffect(() => {
    if (!hub || thread === null || roomOfThread(thread) !== null) return;
    let current = true;
    void hub.call<{ readonly has?: HardwareSources }>("viewer.rail", { thread }).then(
      ({ has }) => {
        if (!current) return;
        const views = hardwareViewsOf(has ?? {});
        setFound({
          thread,
          views: drawingStore ? views : views.filter((view) => !isDrawing(view)),
        });
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub, thread, revision]);
  return found !== null && found.thread === thread ? found.views : null;
}

/**
 * Opens a thread's hardware: over the chat on a phone, and beside it where the window has room, as
 * on an unfolded one. A project's own is under `projectHomeThread(projectId)`.
 */
export function useOpenHardwareView(environmentId: EnvironmentId, threadId: string) {
  const navigation = useNavigation();
  const { fileInspector } = useWorkspacePaneState();
  const showBeside = useShowBesideThread();
  return (view?: HardwareView) => {
    const asked = view ? { view } : {};
    const beside =
      fileInspector.supported &&
      showBeside({ environmentId, threadId }, { type: "hardware", ...asked });
    if (!beside) navigation.navigate("ThreadHardware", { environmentId, threadId, ...asked });
  };
}

export function useHardwareMenuItems(
  views: ReadonlyArray<HardwareView>,
  open: (view: HardwareView) => void,
  shown?: HardwareView,
): ReadonlyArray<AppBarMenuItem> {
  const messages = useMessages();
  const item = (view: HardwareView): AppBarMenuItem => ({
    id: view,
    title: messages(HARDWARE_VIEW_META[view].label),
    icon: HARDWARE_VIEW_META[view].icon,
    ...(shown === undefined ? {} : { selected: view === shown }),
    onPress: () => open(view),
  });
  const groups = [views.filter(isDrawing), views.filter((view) => !isDrawing(view))];
  return groups.flatMap((group, index) =>
    group.length === 0 ? [] : [{ id: String(index), inline: true, items: group.map(item) }],
  );
}

/** A bar's menu of the thread's hardware views; null while its project has none. */
export function useHardwareMenu(
  environmentId: EnvironmentId,
  thread: string | null,
): AppBarMenu | null {
  const messages = useMessages();
  const views = useHardwareViews(environmentId, thread) ?? [];
  const items = useHardwareMenuItems(views, useOpenHardwareView(environmentId, thread ?? ""));
  return items.length === 0
    ? null
    : {
        title: messages(msg("Hardware")),
        icon: "cpu",
        separateBackground: false,
        pinned: true,
        items,
      };
}
