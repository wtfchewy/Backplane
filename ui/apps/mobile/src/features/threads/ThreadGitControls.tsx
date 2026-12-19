import { useNavigation } from "@react-navigation/native";
import type { PushAction } from "@t3tools/backplane/push";
import {
  AuthSourceControlWriteScope,
  EnvironmentId,
  type ProjectScript,
  ThreadId,
  type VcsStatusResult,
} from "@t3tools/contracts";
import { mSource, useGT, useMessages } from "gt-react-native";

import type { AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";
import type { MessageResolver } from "../../i18n/messages";
import { pushThread, usePushProgress } from "../../state/thread-push";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { vcsEnvironment } from "../../state/vcs";
import { useHub } from "../settings/hub/useHub";
import { buildThreadTerminalMenu, type TerminalMenuSession } from "../terminal/terminalMenu";
import { compactMenuBranchLabel, compactMenuStatus } from "./ThreadGitControls.logic";

export type ThreadGitMenuProps = {
  readonly environmentId: EnvironmentId | string;
  readonly threadId: ThreadId | string;
  /** The folder the thread works in. */
  readonly cwd: string | null;
  readonly hasThread?: boolean;
  readonly gitStatus: VcsStatusResult | null;
};

export type ThreadGitControlsProps = ThreadGitMenuProps & {
  readonly canOpenTerminal: boolean;
  readonly canOperateTerminal: boolean;
  readonly canOpenFiles: boolean;
  readonly projectScripts: ReadonlyArray<ProjectScript>;
  readonly terminalSessions: ReadonlyArray<TerminalMenuSession>;
  readonly onOpenTerminal: (terminalId?: string | null) => void;
  readonly onOpenNewTerminal: () => void;
  readonly onRunProjectScript: (script: ProjectScript) => Promise<void>;
};

export function threadTerminalMenu(
  props: ThreadGitControlsProps,
  resolve: MessageResolver = mSource,
): AppBarMenu | null {
  return buildThreadTerminalMenu(props, resolve);
}

/**
 * What changed in a thread's folder, and the ways to send it on; null where nothing is tracked.
 * Shared by the thread's bar and the review.
 */
export function useThreadGitMenuDefinition(props: ThreadGitMenuProps): AppBarMenu | null {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const environmentId = EnvironmentId.make(String(props.environmentId));
  const thread = { environmentId, threadId: ThreadId.make(String(props.threadId)) };
  const hub = useHub(environmentId);
  const canWrite = useEnvironmentScope(environmentId, AuthSourceControlWriteScope);
  const pushing = usePushProgress(thread).phase === "running";
  const refreshStatus = useAtomCommand(vcsEnvironment.refreshStatus, { reportFailure: false });
  const { gitStatus, cwd } = props;
  if (props.hasThread === false || !gitStatus?.isRepo) return null;
  const push = (action: PushAction) => {
    if (!hub) return;
    void pushThread(hub, thread, action, messages).finally(() => {
      if (cwd) void refreshStatus({ environmentId, input: { cwd } });
    });
  };
  const pushes: ReadonlyArray<AppBarMenuItem> =
    hub && !hub.pairedBrowser && canWrite && gitStatus.hasPrimaryRemote
      ? [
          {
            id: "changes-push",
            title: gt`Commit & push`,
            icon: "arrow.up.circle",
            disabled: pushing,
            onPress: () => push("commit_push"),
          },
          {
            id: "changes-pull-request",
            title: gt`Create PR`,
            icon: "arrow.up.right.circle",
            disabled: pushing,
            onPress: () => push("commit_push_pr"),
          },
        ]
      : [];
  return {
    title: gt`Changes`,
    icon: "point.topleft.down.curvedto.point.bottomright.up",
    separateBackground: false,
    items: [
      ...(gitStatus.refName
        ? [
            {
              id: "changes-branch",
              title: compactMenuBranchLabel(gitStatus.refName),
              icon: "point.topleft.down.curvedto.point.bottomright.up" as const,
              disabled: true,
              subtitle: compactMenuStatus(gitStatus, messages),
              onPress: () => {},
            },
          ]
        : []),
      {
        id: "changes-review",
        title: gt`Review changes`,
        icon: "text.bubble",
        onPress: () => navigation.navigate("ThreadReview", thread),
      },
      ...pushes,
    ],
  };
}
