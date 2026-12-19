import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EditorId,
  EnvironmentId,
  ProjectId,
  ResolvedKeybindingsConfig,
  ThreadId,
} from "@t3tools/contracts";

import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";

import type { ComposerThreadTarget, DraftId } from "../../composerDraftStore";
import { type EnvMode, type EnvironmentOption } from "../BranchToolbar.logic";
import { BranchToolbar } from "../BranchToolbar";
import { T } from "gt-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { ThreadDetailsCard } from "./ThreadDetailsCard";
import { OpenInPicker } from "./OpenInPicker";
import { ThreadDetailsTasks } from "./ThreadDetailsTasks";
import { BranchRow, ChangesRow } from "../../backplane/threads/FolderRows";
import { OrderSection } from "../../backplane/threads/Ordering";
import { RelatedSection } from "../../backplane/threads/RelatedSection";
import { UsageSection } from "../../backplane/threads/UsageSection";
import { BotSection } from "../../backplane/crew/BotSection";
import { isCrewProject, roomOfThread } from "@t3tools/backplane/crew";
import { RoomSection } from "../../backplane/crew/RoomSection";
import { SwarmSection } from "../../backplane/crew/SwarmSection";
import { DesignSection } from "../../backplane/design/DesignSection";
import { WorkSection } from "../../backplane/threads/WorkSection";
import type { TaskListPlan } from "../../session-logic";
import { ThreadDetailsItemsMenuItems } from "./ThreadDetailsItemsMenu";
import {
  resolveThreadDetailsOrder,
  resolveThreadDetailsVisibility,
  THREAD_DETAILS_ITEMS,
  type ThreadDetailsBlockId,
} from "./threadDetailsItems";
import { ThreadDetailsBlocks } from "./ThreadDetailsBlocks";
import { useClientSettings } from "../../hooks/useSettings";
import { useProject, useServerConfigs } from "../../state/entities";
import { cn } from "../../lib/utils";
import { SlidersHorizontalIcon } from "lucide-react";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "./threadDetailsPanelStyles";
import { Menu, MenuPopup } from "../ui/menu";

interface ThreadDetailsPanelProps extends Pick<
  ComponentProps<typeof ThreadDetailsCard>,
  "anchor" | "handle"
> {
  forceNewWorktree?: boolean;
  environmentId: EnvironmentId;
  threadId: ThreadId;
  projectId: ProjectId;
  worktreePath: string | null;
  isServerThread: boolean;
  draftId?: DraftId;
  composerDraftTarget: ComposerThreadTarget;
  keybindings: ResolvedKeybindingsConfig;
  availableEditors: ReadonlyArray<EditorId>;
  showOpenInPicker: boolean;
  openInShortcutEnabled: boolean;
  gitCwd: string | null;
  isGitRepo: boolean;
  /** False when no worktree can come from this folder, so it offers no workspace modes. */
  offersWorkspaceModes: boolean;
  envLocked: boolean;
  availableEnvironments: readonly EnvironmentOption[];
  onEnvironmentChange?: (environmentId: EnvironmentId) => void;
  onEnvModeChange: (mode: EnvMode) => void;
  envMode: EnvMode;
  onOpenChanges?: () => void;
  taskList: TaskListPlan | null;
}

export function ThreadDetailsPanel(props: ThreadDetailsPanelProps) {
  const visible = useClientSettings(resolveThreadDetailsVisibility);
  const order = useClientSettings(resolveThreadDetailsOrder);
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const project = useProject(scopeProjectRef(props.environmentId, props.projectId));
  const serverConfig = useServerConfigs().get(props.environmentId);
  // A bot's chat or a room works in no checkout.
  const ofCrew = isCrewProject(props.projectId);
  const isRoom = roomOfThread(props.threadId) !== null;
  // A No project thread's folder sits inside the shared scratch root, so it must never get git.
  // Until the config and project load, a No project thread looks like any other folder.
  const offersGit =
    !ofCrew &&
    props.gitCwd !== null &&
    serverConfig !== undefined &&
    project !== null &&
    !isScratchProject(project, serverConfig.scratchWorkspaceRoot);
  const branchToolbarProps = {
    environmentId: props.environmentId,
    projectId: props.projectId,
    worktreePath: props.worktreePath,
    isServerThread: props.isServerThread,
    onEnvModeChange: props.onEnvModeChange,
    envMode: props.envMode,
    envLocked: props.envLocked,
    forceNewWorktree: props.forceNewWorktree ?? false,
  };

  return (
    <ThreadDetailsCard
      threadRef={{ environmentId: props.environmentId, threadId: props.threadId }}
      anchor={props.anchor}
      handle={props.handle}
      contentKey={`${order.join()}:${THREAD_DETAILS_ITEMS.filter((item) => visible[item.id])
        .map((item) => item.id)
        .join()}`}
      onContextMenu={(event) => {
        // Popups the card opens bubble here through React; they, fields, links, and selected text
        // keep their own menus.
        const target = event.target;
        const selection = event.currentTarget.ownerDocument.getSelection();
        if (
          !(target instanceof Element) ||
          !event.currentTarget.contains(target) ||
          target.closest("input, textarea, [contenteditable], a[href]") ||
          (selection &&
            !selection.isCollapsed &&
            (event.currentTarget.contains(selection.anchorNode) ||
              event.currentTarget.contains(selection.focusNode)))
        )
          return;
        event.preventDefault();
        setMenuPosition({ x: event.clientX, y: event.clientY });
      }}
    >
      {(density) => {
        // Section flags follow the rows that will render, so no empty section steals the divider rule.
        const show = {
          environment: density === "full" && visible.environment && !ofCrew,
          workspace: density === "full" && visible.workspace && !ofCrew,
          openIn:
            density !== "essential" &&
            !ofCrew &&
            visible.openIn &&
            props.showOpenInPicker &&
            props.availableEditors.length > 0,
          branch: offersGit && props.isGitRepo && visible.branch,
          changes: offersGit && props.isGitRepo && visible.changes,
        };
        const runContextProps = {
          layout: "panel",
          availableEnvironments: props.availableEnvironments,
          ...(props.onEnvironmentChange ? { onEnvironmentChange: props.onEnvironmentChange } : {}),
          ...branchToolbarProps,
          // Workspace modes follow the composer's rule, not this folder's own status.
          showGitControls: props.offersWorkspaceModes,
        } satisfies ComponentProps<typeof BranchToolbar>;
        const blocks: Record<ThreadDetailsBlockId, ReactNode> = {
          environment: show.environment ? (
            <BranchToolbar
              {...runContextProps}
              panelSection="machine"
              badgeWorkspaceMode={!show.workspace}
            />
          ) : null,
          workspace: show.workspace ? (
            <BranchToolbar
              {...runContextProps}
              panelSection="workspace"
              machineRowHidden={!show.environment}
            />
          ) : null,
          openIn: show.openIn ? (
            <OpenInPicker
              keybindings={props.keybindings}
              environmentId={props.environmentId}
              availableEditors={props.availableEditors}
              openInCwd={props.gitCwd}
              enableShortcut={props.openInShortcutEnabled}
              displayMode="panel"
            />
          ) : null,
          branch:
            show.branch && props.gitCwd ? (
              <BranchRow environmentId={props.environmentId} cwd={props.gitCwd} />
            ) : null,
          changes:
            show.changes && props.gitCwd && props.onOpenChanges ? (
              <ChangesRow
                environmentId={props.environmentId}
                cwd={props.gitCwd}
                thread={props.draftId ? null : props.threadId}
                onOpen={props.onOpenChanges}
              />
            ) : null,
          design:
            visible.design && !props.draftId && !ofCrew ? (
              <DesignSection threadRef={scopeThreadRef(props.environmentId, props.threadId)} />
            ) : null,
          work:
            visible.work && !props.draftId ? (
              <>
                <WorkSection thread={props.threadId} />
                <BotSection thread={props.threadId} />
              </>
            ) : null,
          relationships:
            density === "full" && !props.draftId && visible.lineage ? (
              <RelatedSection threadRef={scopeThreadRef(props.environmentId, props.threadId)} />
            ) : null,
          tasks:
            visible.tasks && props.taskList ? (
              <ThreadDetailsTasks plan={props.taskList} compact={density !== "full"} />
            ) : null,
          usage:
            visible.usage && !props.draftId && density !== "essential" ? (
              <UsageSection thread={props.threadId} />
            ) : null,
        };
        if (isRoom) {
          const room = { environmentId: props.environmentId, thread: props.threadId };
          return (
            <>
              <SwarmSection {...room} />
              <RoomSection {...room} />
            </>
          );
        }
        return (
          <>
            <div className="group/details-items">
              {props.draftId ? null : <OrderSection thread={props.threadId} />}
              <ThreadDetailsBlocks order={order} blocks={blocks} density={density} />

              {/* Shown only when no section above has content, so an emptied card can be refilled. */}
              <div className="p-2 group-has-[[data-thread-details-block]:not(:empty)]/details-items:hidden">
                <ThreadDetailsControl
                  size="xs"
                  variant="ghost"
                  part="row"
                  panel
                  onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setMenuPosition({ x: rect.left, y: rect.bottom });
                  }}
                >
                  <SlidersHorizontalIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} aria-hidden />
                  <span className={cn("ml-0.5", THREAD_DETAILS_PANEL_LABEL_CLASS)}>
                    <T>Choose what to show</T>
                  </span>
                </ThreadDetailsControl>
              </div>
            </div>

            <Menu
              open={menuPosition !== null}
              onOpenChange={(open) => !open && setMenuPosition(null)}
            >
              <MenuPopup
                anchor={
                  menuPosition
                    ? {
                        getBoundingClientRect: () =>
                          new DOMRect(menuPosition.x, menuPosition.y, 0, 0),
                      }
                    : undefined
                }
                align="start"
                side="bottom"
              >
                <ThreadDetailsItemsMenuItems />
              </MenuPopup>
            </Menu>
          </>
        );
      }}
    </ThreadDetailsCard>
  );
}
