import { useGT, useMessages } from "gt-react-native";
import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { roomOfThread } from "@t3tools/backplane/crew";
import { useState } from "react";
import { View } from "react-native";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  threadTitleSnoozes,
  threadTitleActions,
  threadTitleDeadline,
} from "@t3tools/client-runtime/state/thread-list";
import { AuthOrchestrationOperateScope, EnvironmentId } from "@t3tools/contracts";

import * as Dialog from "../../components/ui/Dialog";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScopeDenied } from "../../state/session";
import { isDuoDevice } from "../../lib/device-type";
import { useDeviceType } from "../../native/native-layout-metrics";
import { useNowAfter } from "../../lib/clock";
import { useThreadListActions } from "../home/useThreadListActions";
import { CustomSnoozeSheet } from "./CustomSnoozeSheet";
import { useThreadListNow } from "./use-thread-list-now";

import { AppBar } from "../../components/ui/AppBar";
import type { AppBarAction, AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";
import {
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../layout/AdaptiveWorkspaceLayout";
import { useCrewDetailsAction } from "../crew/useCrewDetailsAction";
import { useHardwareMenu } from "../hardware/useHardwareViews";
import type { ThreadInspectorMode } from "./thread-inspector-navigation";
import { useWorkspaceBackNavigation } from "./useWorkspaceBackNavigation";
import {
  threadTerminalMenu,
  useThreadGitMenuDefinition,
  type ThreadGitControlsProps,
} from "./ThreadGitControls";

/** From here the bar holds a button for each menu. */
const ROOMY_PANE_WIDTH = 600;

export function ThreadHeader(props: {
  readonly thread?: EnvironmentThreadShell;
  readonly title: string;
  readonly subtitle: string;
  readonly subtitleAccent?: boolean;
  readonly gitControls: ThreadGitControlsProps;
  readonly activityMenu?: AppBarMenu | null;
  readonly onReturnToThread?: () => void;
  readonly draft?: boolean;
  readonly hasThreadCwd: boolean;
  readonly inspectorMode: ThreadInspectorMode | null;
  readonly onOpenFilesInspector: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const goBack = useWorkspaceBackNavigation();
  const { toggleAuxiliaryPane } = useAdaptiveWorkspaceLayout();
  const { panes } = useWorkspacePaneState();
  const duo = isDuoDevice(useDeviceType());
  const gitMenu = useThreadGitMenuDefinition(props.gitControls);
  const terminalMenu = threadTerminalMenu(props.gitControls, m);
  const environmentId = EnvironmentId.make(String(props.gitControls.environmentId));
  const hardwareMenu = useHardwareMenu(environmentId, props.thread?.id ?? null);
  const crewDetails = useCrewDetailsAction(environmentId, props.thread);
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const denied = useEnvironmentScopeDenied(environmentId, AuthOrchestrationOperateScope);
  // A bot and a room are never settled or snoozed.
  const thread = !denied && serverConfig && !crewDetails ? props.thread : undefined;
  const triage = useThreadListActions();
  const [customFor, setCustomFor] = useState<string | null>(null);
  const listNow = useThreadListNow(thread ? [thread] : []);
  const gateNow = useNowAfter(threadTitleDeadline(thread ?? null));
  const now = new Date(Math.max(Date.parse(listNow), gateNow)).toISOString();
  const menu = thread && threadTitleActions(thread, now);
  const snoozeKey = thread && menu?.snooze ? `${environmentId}:${thread.id}` : null;
  if (customFor !== null && customFor !== snoozeKey) setCustomFor(null);
  const titleMenu: AppBarMenuItem[] = [];
  if (thread && menu && serverConfig) {
    if (snoozeKey) {
      const date = new Date(now);
      const choices = threadTitleSnoozes(date, serverConfig.settings.snoozePresets, m);
      titleMenu.push({
        id: `${snoozeKey}:${date.toDateString()}`,
        title: gt`Snooze until`,
        icon: "clock",
        items: [
          ...choices.map(({ pick, ...item }) => ({
            ...item,
            onPress: () => {
              const until = pick();
              if (until) void triage.snoozeThread(thread, until);
              else
                Dialog.alert(
                  gt`Could not snooze thread`,
                  gt`That snooze time has passed. Choose another time.`,
                );
            },
          })),
          {
            id: "custom",
            title: gt({ context: "custom snooze time" })`Custom…`,
            onPress: () => setCustomFor(snoozeKey),
          },
        ],
      });
    }
    const id = menu.primary;
    const action =
      id === "unsnoozeThread"
        ? { title: gt`Wake thread`, icon: "clock" }
        : id === "unsettleThread"
          ? {
              title: gt({ context: "verb, thread action" })`Un-settle`,
              icon: "arrow.uturn.backward",
            }
          : { title: gt({ context: "verb, thread action" })`Settle`, icon: "checkmark" };
    titleMenu.push({ id, ...action, onPress: () => void triage[id](thread) });
  }
  const filesVisible = props.inspectorMode === "files" && panes.auxiliaryPaneVisible;
  // The Duo's bar holds two buttons: its tabs take the rest of the edge.
  const roomy = panes.contentPaneWidth >= ROOMY_PANE_WIDTH && !duo;
  // A project's board and schematic come before its folder; on a phone's width only one fits.
  const filesInMenu = !roomy && hardwareMenu !== null;
  const files: AppBarAction | null = props.hasThreadCwd
    ? {
        accessibilityLabel: filesVisible ? gt`Close files` : gt`Open files`,
        icon: "folder",
        selected: filesVisible,
        disabled: !props.gitControls.canOpenFiles,
        separateBackground: false,
        onPress: filesVisible ? toggleAuxiliaryPane : props.onOpenFilesInspector,
      }
    : null;
  const menus = [gitMenu, terminalMenu].filter((entry): entry is AppBarMenu => entry !== null);
  const activity = props.activityMenu?.items ?? [];
  const details: ReadonlyArray<AppBarMenuItem> =
    props.thread && roomOfThread(props.thread.id) === null
      ? [
          {
            id: "thread-details",
            title: gt`Thread details`,
            icon: "info.circle",
            onPress: () =>
              navigation.navigate("ThreadDetails", {
                environmentId,
                threadId: props.thread!.id,
              }),
          },
        ]
      : [];
  // Beside the list there is room for a button each; on a phone's width they would leave the
  // title a word long.
  const more: AppBarMenu = {
    title: gt({ context: "menu of everything else a thread has" })`More`,
    icon: "ellipsis",
    separateBackground: false,
    items: [
      ...details,
      ...activity,
      ...(files && filesInMenu
        ? [
            {
              id: "more:files",
              title: gt`Files`,
              icon: "folder",
              disabled: files.disabled,
              onPress: files.onPress,
            },
          ]
        : []),
      ...menus.map(({ title, icon, items }): AppBarMenuItem => ({
        id: `more:${title}`,
        title,
        ...(typeof icon === "string" ? { icon } : {}),
        items,
      })),
    ],
  };
  const barMenus = [
    ...(hardwareMenu ? [hardwareMenu] : []),
    ...(roomy
      ? menus.map((entry, index) =>
          index === 0 ? { ...entry, items: [...details, ...activity, ...entry.items] } : entry,
        )
      : [more]),
  ];

  const bar = (
    <AppBar
      title={props.title}
      titleMenu={{ items: titleMenu, paneWidth: panes.contentPaneWidth }}
      subtitle={props.subtitle}
      subtitleAccent={props.subtitleAccent}
      onBackToList={goBack}
      backInSplitView={
        props.onReturnToThread
          ? {
              accessibilityLabel: gt`Return to chat`,
              icon: "chevron.left",
              onPress: props.onReturnToThread,
            }
          : undefined
      }
      actions={[...(crewDetails ? [crewDetails] : []), ...(files && !filesInMenu ? [files] : [])]}
      menus={barMenus}
      hideBottomBorder
    />
  );
  if (!thread || !customFor || customFor !== snoozeKey) return bar;
  return (
    <>
      {bar}
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1 }}>
        <CustomSnoozeSheet
          onClose={() => setCustomFor(null)}
          onSnooze={(until) => void triage.snoozeThread(thread, until)}
        />
      </View>
    </>
  );
}
