import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { type ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import {
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  ShuffleIcon,
  Trash2Icon,
  UserPlusIcon,
  UsersRoundIcon,
  WaypointsIcon,
} from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import {
  RelativeTimeLabel,
  resolveSidebarThreadStatus,
  ThreadTopStatusLabel,
} from "~/components/sidebar/SidebarThreadRow";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { Button } from "~/components/ui/button";
import { CollapsibleSectionHeader } from "~/components/ui/collapsible-section-header";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { SidebarGroup } from "~/components/ui/sidebar";
import { toastManager } from "~/components/ui/toast";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { textDirection } from "~/textDirection";
import { useUiStateStore } from "~/uiStateStore";
import type { HubConnection } from "@t3tools/backplane/hub";
import { useLiveHub } from "../viewers/useHardwareViews";
import { CatAvatar } from "./CatAvatar";
import { moodOf } from "@t3tools/backplane/cat";
import {
  changeLook,
  crewOrder,
  currentCrew,
  deleteBot,
  deleteRoom,
  roomThreadId,
  watchCrew,
  whenListed,
  type Crew,
  type HubBot,
  type HubRoom,
} from "@t3tools/backplane/crew";
import { NewBotDialog, NewRoomDialog, RenameBotDialog } from "./CrewDialogs";
import { isSwarmListed, type HubSwarm } from "@t3tools/backplane/swarm";
import { openNewSwarm } from "./swarmDialogStore";

const EXPANDED_KEY = "backplane:crew-expanded";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function CrewRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly bot: HubBot | undefined;
  readonly room: HubRoom | undefined;
  readonly swarm: HubSwarm | undefined;
  readonly hub: HubConnection | undefined;
  readonly isActive: boolean;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const { thread, bot, room, hub } = props;
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const localVisit = useUiStateStore(
    (state) =>
      state.threadLastVisitedAtById[
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
      ],
  );
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisit);
  const { status, topStatus } = resolveSidebarThreadStatus(thread, lastVisitedAt, null, gt);

  const act = async (title: string, run: (hub: HubConnection) => Promise<unknown>) => {
    if (!hub) return;
    try {
      await run(hub);
    } catch (error) {
      toastManager.add({ type: "error", title, description: messageOf(error) });
    }
  };
  const remove = async () => {
    const question = bot?.ask
      ? [bot.ask.title, bot.ask.body]
      : [gt`Delete room "${{ name: thread.title }}"?`, gt`Its messages are removed.`];
    const confirmed = await readLocalApi()?.dialogs.confirm(question.join("\n"), {
      variant: "destructive",
    });
    if (!confirmed) return;
    await act(gt`Could not delete ${{ name: thread.title }}`, async (live) => {
      await (bot ? deleteBot(live, bot.id) : deleteRoom(live, room!.id));
      // Its chat is gone with it.
      if (props.isActive) await navigate({ to: "/", replace: true });
    });
  };
  const canDelete = (bot ?? room)?.delete === true;
  const hasMenu = bot !== undefined || canDelete;

  return (
    <li
      className="group/crew-row relative list-none"
      onContextMenu={(event) => {
        if (!hasMenu) return;
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      <button
        type="button"
        data-sidebar-row={scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))}
        data-testid="crew-row"
        aria-current={props.isActive ? "page" : undefined}
        onClick={props.onOpen}
        className={cn(
          "group/sidebar-row flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          props.isActive
            ? "bg-sidebar-row-active text-sidebar-foreground light:ring-1 light:ring-inset light:ring-sidebar-border/70"
            : "bg-transparent text-sidebar-foreground hover:bg-sidebar-row-hover",
        )}
      >
        {bot ? (
          <CatAvatar look={bot.look} color={bot.color} mood={moodOf(status)} className="-mx-0.5" />
        ) : props.swarm ? (
          <WaypointsIcon aria-hidden className="size-4 shrink-0 text-(--sidebar-icon-color)" />
        ) : (
          <UsersRoundIcon aria-hidden className="size-4 shrink-0 text-(--sidebar-icon-color)" />
        )}
        <span className="min-w-0 flex-1 truncate font-medium" dir={textDirection(thread.title)}>
          {thread.title}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground/55 tabular-nums group-focus-within/crew-row:opacity-0 group-hover/crew-row:opacity-0">
          {topStatus ? (
            <ThreadTopStatusLabel topStatus={topStatus} status={status} thread={thread} />
          ) : thread.latestUserMessageAt ? (
            <RelativeTimeLabel timestamp={thread.latestUserMessageAt} />
          ) : null}
        </span>
      </button>
      {hasMenu ? (
        <Menu open={menuOpen} onOpenChange={setMenuOpen}>
          <MenuTrigger
            render={
              <Button
                size="icon-micro"
                variant="ghost-muted"
                aria-label={gt`Actions for ${{ name: thread.title }}`}
                className="absolute end-2 top-1/2 -translate-y-1/2 opacity-0 group-hover/crew-row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
              />
            }
          >
            <EllipsisIcon className="size-3.5" />
          </MenuTrigger>
          <MenuPopup align="end">
            {bot ? (
              <MenuItem onClick={() => setRenaming(true)}>
                <PencilIcon />
                {gt`Rename bot`}
              </MenuItem>
            ) : null}
            {bot ? (
              <MenuItem
                onClick={() =>
                  void act(gt`Could not change the cat`, (live) => changeLook(live, bot.id))
                }
              >
                <ShuffleIcon />
                {gt`Different cat`}
              </MenuItem>
            ) : null}
            {canDelete ? (
              <MenuItem variant="destructive" onClick={() => void remove()}>
                <Trash2Icon />
                {bot ? gt`Delete bot` : gt`Delete room`}
              </MenuItem>
            ) : null}
          </MenuPopup>
        </Menu>
      ) : null}
      {renaming && bot && hub ? (
        <RenameBotDialog hub={hub} bot={bot} onClose={() => setRenaming(false)} />
      ) : null}
    </li>
  );
}

/** The bots and their rooms, above the projects' threads. */
export function CrewSection(props: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly routeThreadKey: string | null;
  readonly onOpenThread: (ref: ScopedThreadRef) => unknown;
}) {
  const gt = useGT();
  const hub = useLiveHub();
  const crew = useSyncExternalStore(watchCrew, currentCrew);
  const [expanded, setExpanded] = useLocalStorage(EXPANDED_KEY, true, Schema.Boolean);
  const [making, setMaking] = useState<"bot" | "room" | null>(null);
  const isRouted = (thread: EnvironmentThreadShell) =>
    props.routeThreadKey === scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
  const threadById = new Map(props.threads.map((thread) => [String(thread.id), thread]));
  const swarmOf = (id: string) => crew.swarms.find((swarm) => roomThreadId(swarm.id) === id);
  const [openedAt] = useState(Date.now);
  const environmentId = usePrimaryEnvironmentId();
  const openMade = async (threadOf: (crew: Crew) => string | undefined) => {
    const thread = await whenListed(threadOf);
    if (thread && environmentId) {
      props.onOpenThread(scopeThreadRef(environmentId, ThreadId.make(thread)));
    }
  };
  const rows = crewOrder(crew).flatMap((id) => {
    const thread = threadById.get(id);
    const swarm = swarmOf(id);
    if (!thread) return [];
    if (!swarm || isRouted(thread)) return thread;
    const visitedAt = Date.parse(String(thread.lastVisitedAt ?? "")) || 0;
    return isSwarmListed(swarm, visitedAt, openedAt) ? thread : [];
  });

  return (
    <SidebarGroup>
      <div className="group/crew-header relative">
        <CollapsibleSectionHeader
          expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          data-testid="sidebar-crew-toggle"
          accessory={<span className="size-5 shrink-0" />}
        >
          {gt`Crew`}
        </CollapsibleSectionHeader>
        <Menu>
          <MenuTrigger
            render={
              <Button
                size="icon-micro"
                variant="ghost-muted"
                aria-label={gt`New bot, room or swarm`}
                className="absolute end-7 top-1/2 -translate-y-1/2"
              />
            }
          >
            <PlusIcon className="size-3.5" />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={() => setMaking("bot")}>
              <UserPlusIcon />
              {gt`New bot`}
            </MenuItem>
            <MenuItem disabled={crew.bots.length === 0} onClick={() => setMaking("room")}>
              <UsersRoundIcon />
              {gt`New room`}
            </MenuItem>
            <MenuItem onClick={() => openNewSwarm(null)}>
              <WaypointsIcon />
              {gt`New swarm`}
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>
      {expanded ? (
        <ul className="flex flex-col gap-px" aria-label={gt`Crew`}>
          {rows.map((thread) => (
            <CrewRow
              key={thread.id}
              thread={thread}
              bot={crew.bots.find((bot) => bot.thread === thread.id)}
              room={crew.rooms.find((room) => roomThreadId(room.id) === thread.id)}
              hub={hub}
              swarm={swarmOf(thread.id)}
              isActive={isRouted(thread)}
              onOpen={() => props.onOpenThread(scopeThreadRef(thread.environmentId, thread.id))}
            />
          ))}
        </ul>
      ) : null}
      {making === "bot" && hub ? (
        <NewBotDialog
          hub={hub}
          first={crew.bots.length === 0}
          onCreated={(threadOf) => void openMade(threadOf)}
          onClose={() => setMaking(null)}
        />
      ) : null}
      {making === "room" && hub ? (
        <NewRoomDialog
          hub={hub}
          bots={crew.bots}
          onCreated={(threadOf) => void openMade(threadOf)}
          onClose={() => setMaking(null)}
        />
      ) : null}
    </SidebarGroup>
  );
}
