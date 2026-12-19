/** The hardware of a thread or a project: one view at a time, and the list of the others. */
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { shownDrawingOf, showOf, takeShow } from "@t3tools/backplane/hardware/agentShow";
import type { Show } from "@t3tools/backplane/hardware/shownDrawing";
import type { HubConnection } from "@t3tools/backplane/hub";
import { isDrawing, isHardwareView, type HardwareView } from "@t3tools/backplane/views";
import { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent, type ReactNode } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppBar } from "../../components/ui/AppBar";
import { AppText as Text } from "../../components/ui/AppText";
import { EmptyState } from "../../components/ui/EmptyState";
import { usePaneRole } from "../../components/ui/Pane";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useShownHere } from "../../native/useShownHere";
import { useEnvironmentPresentation } from "../../state/presentation";
import { useWorkspacePaneState } from "../layout/AdaptiveWorkspaceLayout";
import { useRetryEnvironment } from "../connection/useRetryEnvironment";
import { useHub } from "../settings/hub/useHub";
import { useShowBesideThread } from "../threads/thread-inspector-navigation";
import { useWorkspaceBackNavigation } from "../threads/useWorkspaceBackNavigation";
import { DesignPage } from "./design/DesignPage";
import { DrawingPage } from "./DrawingPage";
import { drawingStore } from "./nativeDrawing";
import { useHardwareViews } from "./useHardwareViews";

type Props = StaticScreenProps<{
  readonly environmentId: string;
  /** A thread, or `projectHomeThread(projectId)`. */
  readonly threadId: string;
  readonly view?: string;
  /** Asked for over the whole page, so it stays there. */
  readonly full?: boolean;
}>;

const CONNECTING = new Set(["connecting", "reconnecting", "connected"]);

export function HardwareScreen({ route }: Props) {
  const navigation = useNavigation();
  const { environmentId, threadId, view, full } = route.params;
  const beside = useWorkspacePaneState().fileInspector.supported && full !== true;
  const showBeside = useShowBesideThread();
  const moveBeside = useEffectEvent(() => {
    if (!navigation.isFocused()) return;
    showBeside({ environmentId, threadId }, { type: "hardware", ...(view ? { view } : {}) });
  });
  // Unfolding makes room for the chat this was opened over.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the window's width decides which of two routes shows the view
  useEffect(() => {
    if (beside) moveBeside();
  }, [beside]);
  return (
    <HardwareViews
      environmentId={EnvironmentId.make(environmentId)}
      thread={threadId}
      view={view}
      onView={(next) => navigation.setParams({ view: next })}
    />
  );
}

/** A thread's hardware beside its chat, for `ThreadRouteScreen`'s inspector. */
export function HardwareBeside(props: ViewsProps) {
  const { panes } = useWorkspacePaneState();
  return panes.auxiliaryPaneVisible ? <HardwareViews {...props} /> : null;
}

interface ViewsProps {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly view: string | undefined;
  readonly onView: (view: HardwareView) => void;
}

function HardwareViews({ environmentId, thread, view: asked, onView: open }: ViewsProps) {
  const gt = useGT();
  const hub = useHub(environmentId);
  const views = useHardwareViews(environmentId, thread);
  const { presentation } = useEnvironmentPresentation(environmentId);
  const retry = useRetryEnvironment();
  useAgentShow(hub, thread, open);

  if (!hub && !CONNECTING.has(presentation?.connection.phase ?? "connecting")) {
    return (
      <Waiting>
        <EmptyState
          variant="plain"
          title={gt`Not connected`}
          detail={gt`The drawings come from the hub this project is on.`}
          actionLabel={gt`Try again`}
          onAction={() => retry(environmentId)}
        />
      </Waiting>
    );
  }
  if (!hub || views === null) {
    return (
      <Waiting>
        <AppActivityIndicator />
        <Text textRole="footnote" className="mt-3 text-foreground-muted">
          {hub ? gt`Loading…` : gt`Connecting to the hub…`}
        </Text>
      </Waiting>
    );
  }
  // An agent can show a drawing it made this turn, which the list of views does not have yet.
  const known =
    isHardwareView(asked) && (views.includes(asked) || (drawingStore !== null && isDrawing(asked)));
  const view = known ? asked : views[0];
  if (view === undefined) {
    return (
      <Waiting>
        <EmptyState
          variant="plain"
          title={gt`No hardware files`}
          detail={gt`Ask an agent to start a board or a mechanical part.`}
        />
      </Waiting>
    );
  }
  const page = { environmentId, thread, hub, views, onView: open };
  return isDrawing(view) ? (
    <DrawingPage key={`${thread}:${view}`} {...page} view={view} />
  ) : (
    <DesignPage key={`${thread}:${view}`} {...page} view={view} />
  );
}

function Waiting({ children }: { readonly children: ReactNode }) {
  const gt = useGT();
  const back = useWorkspaceBackNavigation();
  const inPane = usePaneRole() === "inspector";
  return (
    <>
      <AppBar
        title={gt`Hardware`}
        hideBottomBorder
        {...(inPane
          ? {}
          : {
              onBack: back,
              backInSplitView: { accessibilityLabel: gt`Back`, icon: "chevron.left" as const },
            })}
      />
      <ScreenContent surface="screen">
        <View className="flex-1 items-center justify-center bg-screen">{children}</View>
      </ScreenContent>
    </>
  );
}

/** Goes to the view the agent shows, while this screen is the one on top. */
function useAgentShow(
  hub: HubConnection | undefined,
  thread: string,
  open: (view: HardwareView) => void,
) {
  const shown = useShownHere();
  const take = useEffectEvent(async (from: HubConnection, show: Show) => {
    const drawing = shownDrawingOf(show);
    if (drawing) {
      if (await takeShow(from, show, drawing)) open(drawing);
    } else if (show.view === "review") open("checks");
  });
  useEffect(() => {
    if (!hub || !shown) return;
    return hub.onPush((push) => {
      const show = showOf(push);
      if (show?.thread === thread) void take(hub, show);
    });
  }, [hub, thread, shown]);
}
