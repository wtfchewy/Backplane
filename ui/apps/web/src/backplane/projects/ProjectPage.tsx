/** A project's own page: its boards and models, its goal, the parts to order and its threads. */
import {
  scopeProjectRef,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { part, plural, T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowUpIcon,
  CircuitBoardIcon,
  MessageSquareIcon,
  PencilIcon,
  PlusIcon,
  TriangleAlertIcon,
  WaypointsIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import {
  RelativeTimeLabel,
  resolveSidebarThreadStatus,
  ThreadTopStatusLabel,
} from "~/components/sidebar/SidebarThreadRow";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { SidebarInset } from "~/components/ui/sidebar";
import { Textarea } from "~/components/ui/textarea";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbText,
} from "~/components/WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "~/components/WorkspacePageContainer";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { isElectron } from "~/env";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { formatBytes } from "~/lib/formatBytes";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useVisibleThreadShells } from "~/state/entities";
import { textDirection } from "~/textDirection";
import { useUiStateStore } from "~/uiStateStore";
import { currentCrew, roomThreadId, watchCrew } from "@t3tools/backplane/crew";
import { openNewSwarm } from "../crew/swarmDialogStore";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { showRefusal } from "../threads/failed";
import { OrderButton } from "../threads/Ordering";
import { HARDWARE_VIEW_META } from "../viewers/hardwareViewMeta";
import { HardwareViewPanel } from "../viewers/HardwareViewPanel";
import { showFile } from "@t3tools/backplane/hardware/shownFile";
import { useHardwareViews, useLiveHub } from "../viewers/useHardwareViews";
import { isDrawing, projectHomeThread, type Drawing } from "@t3tools/backplane/views";
import {
  GOAL_TEMPLATE,
  hasGoal,
  type ProjectHome,
  type ProjectOffer,
  type Unpushed,
} from "@t3tools/backplane/projectHome";
import { openProjectDialog } from "./projectDialogStore";

const ROW =
  "flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm outline-none";
const ROW_BUTTON = cn(
  ROW,
  "cursor-pointer hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
);

export function ProjectPage({ project }: { readonly project: EnvironmentProject }) {
  const gt = useGT();
  const messages = useMessages();
  const hub = useLiveHub();
  const newThread = useNewThreadHandler();
  const { home, offer, unpushed, readme, problem, take, read } = useProjectHome(hub, project.id);
  /** What the person chose beside the page; until then it is the project's first drawing. */
  const [chosen, setView] = useState<Drawing | null | undefined>(undefined);
  const wide = useMediaQuery("lg");
  const stage = projectHomeThread(project.id);
  const drawings = useHardwareViews(stage, null).filter(isDrawing);
  const view = chosen === undefined ? (wide ? (drawings[0] ?? null) : null) : chosen;
  const open = (kind: "board" | "mech", file: string) => {
    showFile(stage, kind, file);
    setView(kind);
  };
  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, project.title)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 flex-1">
        <div className={cn("flex min-w-0 flex-1 flex-col", view && "max-lg:hidden")}>
          <WorkspacePageHeader electron={isElectron}>
            <WorkspaceBreadcrumb ariaLabel={gt`Project`} className="flex-1">
              <WorkspaceBreadcrumbItem current className="shrink gap-1.5">
                <ProjectFavicon project={project} className="size-3.5" />
                <WorkspaceBreadcrumbText>{project.title}</WorkspaceBreadcrumbText>
              </WorkspaceBreadcrumbItem>
            </WorkspaceBreadcrumb>
            {offer ? (
              <OrderButton
                environmentId={project.environmentId}
                thread={offer.thread}
                buy={offer}
              />
            ) : null}
            <Button size="xs" variant="outline" onClick={() => openProjectDialog(project.id)}>
              <PencilIcon />
              <T>Edit project</T>
            </Button>
            <Button
              size="xs"
              onClick={() => void newThread(scopeProjectRef(project.environmentId, project.id))}
            >
              <PlusIcon />
              <T>New thread</T>
            </Button>
          </WorkspacePageHeader>
          <div
            className="min-h-0 flex-1 overflow-y-auto outline-none"
            tabIndex={-1}
            data-workspace-focus-default
          >
            <WorkspacePageContainer>
              <p
                className="truncate px-2.5 font-mono text-muted-foreground text-xs"
                title={home?.root}
              >
                {project.workspaceRoot}
              </p>
              {unpushed ? (
                <UnpushedLine hub={hub} project={project.id} unpushed={unpushed} read={read} />
              ) : null}
              {home ? <Files home={home} open={open} /> : null}
              {problem ? (
                <div className="flex items-center justify-between gap-3 px-2.5 text-sm">
                  <span className="text-muted-foreground">{problem}</span>
                  <Button size="xs" variant="outline" onClick={read}>
                    <T>Try again</T>
                  </Button>
                </div>
              ) : null}
              {home && hub ? (
                <>
                  <Goal key={project.id} hub={hub} home={home} take={take} />
                  <ToOrder home={home} />
                </>
              ) : null}
              <Threads environmentId={project.environmentId} projectId={project.id} />
              <Swarms environmentId={project.environmentId} projectId={project.id} />
              {home && readme ? (
                <Section title={home.readme ?? ""}>
                  <ChatMarkdown
                    className="px-2.5"
                    text={readme}
                    cwd={home.root}
                    environmentId={project.environmentId}
                  />
                </Section>
              ) : null}
            </WorkspacePageContainer>
          </div>
        </div>
        {view ? (
          <div className="flex min-w-0 flex-1 flex-col border-border border-l max-lg:border-l-0">
            <WorkspacePageHeader electron={isElectron} className="border-border/60 border-b">
              <ToggleGroup
                aria-label={gt`View`}
                className="min-w-0 flex-1"
                value={[view]}
                onValueChange={([next]) => {
                  if (next) setView(next as Drawing);
                }}
              >
                {drawings.map((drawing) => (
                  <ToggleGroupItem key={drawing} size="xs" value={drawing}>
                    {messages(HARDWARE_VIEW_META[drawing].label)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <SharedTooltipTrigger
                label={gt`Close`}
                render={
                  <Button
                    size="icon-sm"
                    variant="ghost-muted"
                    aria-label={gt`Close`}
                    onClick={() => setView(null)}
                  >
                    <XIcon />
                  </Button>
                }
              />
            </WorkspacePageHeader>
            <div className="flex min-h-0 flex-1 flex-col">
              <HardwareViewPanel key={view} view={view} thread={stage} visible />
            </div>
          </div>
        ) : null}
      </div>
    </SidebarInset>
  );
}

/** The page as the hub reads it from the project's folder, read again when the window comes back. */
function useProjectHome(hub: HubConnection | undefined, project: string) {
  const [held, setHeld] = useState<{
    readonly project: string;
    readonly home: ProjectHome | null;
    readonly offer: ProjectOffer["buy"];
    readonly unpushed: Unpushed | null;
    readonly readme: string;
    readonly problem: string | null;
  } | null>(null);
  const shown = held?.project === project ? held : null;
  const read = useCallback(() => {
    if (!hub) return;
    const empty = { project, home: null, offer: null, unpushed: null, readme: "", problem: null };
    const change = (part: Partial<typeof held>) =>
      setHeld((now) => ({ ...(now?.project === project ? now : empty), ...part }));
    void hub.call<ProjectHome>("project.home", { project }).then(
      async (home) => {
        change({ home, problem: null });
        if (!home.readme) return change({ readme: "" });
        const thread = projectHomeThread(project);
        const file = await hub
          .call<{ readonly text?: string }>("files.load", { thread, path: home.readme })
          .catch(() => ({ text: "" }));
        change({ readme: file.text ?? "" });
      },
      (error: unknown) => change({ problem: reason(error) }),
    );
    // A browser paired from another device may not order, and is refused this.
    void hub
      .call<ProjectOffer>("thread.buy", { project })
      .then(({ buy }) => change({ offer: buy }))
      .catch(() => change({ offer: null }));
    void hub
      .call<{ readonly unpushed?: Unpushed }>("project.card", { project })
      .then(({ unpushed }) => change({ unpushed: unpushed ?? null }))
      .catch(() => change({ unpushed: null }));
  }, [hub, project]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the project's folder on arrival and when the window is looked at again
  useEffect(() => {
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [read]);
  const take = (home: ProjectHome) =>
    setHeld((now) => (now?.project === project ? { ...now, home } : now));
  return {
    home: shown?.home ?? null,
    offer: shown?.offer ?? null,
    unpushed: shown?.unpushed ?? null,
    readme: shown?.readme ?? "",
    problem: shown?.problem ?? null,
    take,
    read,
  };
}

/** Commits the project's own checkout has that its remote does not, such as saved design files. */
function UnpushedLine({
  hub,
  project,
  unpushed: { count, upstream },
  read,
}: {
  readonly hub: HubConnection | undefined;
  readonly project: string;
  readonly unpushed: Unpushed;
  readonly read: () => void;
}) {
  const gt = useGT();
  const [pushing, setPushing] = useState(false);
  const push = () => {
    setPushing(true);
    void hub
      ?.call("project.push", { project })
      .then(read, showRefusal(gt`Could not push`))
      .then(() => setPushing(false));
  };
  return (
    <div className="flex items-center justify-between gap-3 px-2.5 text-sm">
      <span className="text-muted-foreground">
        {gt`${plural(
          { count },
          {
            one: part`${{ count }} saved change not sent to ${{ upstream }}`,
            other: part`${{ count }} saved changes not sent to ${{ upstream }}`,
          },
        )}`}
      </span>
      {hub?.pairedBrowser ? null : (
        <Button size="xs" variant="outline" disabled={pushing} onClick={push}>
          {pushing ? <Spinner /> : <ArrowUpIcon />}
          <T>Push</T>
        </Button>
      )}
    </div>
  );
}

function Section(props: {
  readonly title: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1">
      <div className="flex min-h-7 items-center justify-between gap-3 px-2.5">
        <h2 className="truncate font-semibold text-sm">{props.title}</h2>
        {props.action}
      </div>
      {props.children}
    </section>
  );
}

const Nothing = ({ children }: { readonly children: ReactNode }) => (
  <p className="px-2.5 py-1 text-muted-foreground text-sm">{children}</p>
);

const SETTLED_SHOWN = 5;
const byNewest = (a: EnvironmentThreadShell, b: EnvironmentThreadShell) =>
  String(b.latestUserMessageAt ?? "").localeCompare(String(a.latestUserMessageAt ?? ""));

function Threads(props: { readonly environmentId: EnvironmentId; readonly projectId: string }) {
  const [all, setAll] = useState(false);
  const threads = useVisibleThreadShells().filter(
    (thread) =>
      thread.environmentId === props.environmentId &&
      thread.projectId === props.projectId &&
      thread.archivedAt === null,
  );
  const open = threads.filter((thread) => thread.settledOverride !== "settled").sort(byNewest);
  const settled = threads.filter((thread) => thread.settledOverride === "settled").sort(byNewest);
  const rest = settled.length - SETTLED_SHOWN;
  return (
    <>
      <Section title={<T>Threads</T>}>
        {open.length === 0 ? (
          <Nothing>
            <T>No open threads.</T>
          </Nothing>
        ) : (
          <ul>
            {open.map((thread) => (
              <ThreadRow key={thread.id} thread={thread} />
            ))}
          </ul>
        )}
      </Section>
      {settled.length > 0 ? (
        <Section
          title={<T>Settled</T>}
          action={
            rest > 0 ? (
              <Button size="xs" variant="ghost" onClick={() => setAll(!all)}>
                {all ? (
                  <T>Show fewer</T>
                ) : (
                  <T>
                    Show <Var>{rest}</Var> more
                  </T>
                )}
              </Button>
            ) : null
          }
        >
          <ul className="text-muted-foreground">
            {settled.slice(0, all ? undefined : SETTLED_SHOWN).map((thread) => (
              <ThreadRow key={thread.id} thread={thread} />
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

/** The project's swarms, the ones that ended included: their boards stay. */
function Swarms(props: { readonly environmentId: EnvironmentId; readonly projectId: string }) {
  const gt = useGT();
  const crew = useSyncExternalStore(watchCrew, currentCrew);
  const navigate = useNavigate();
  const swarms = crew.swarms.filter((swarm) => swarm.project === props.projectId);
  const states = {
    active: gt`Running`,
    paused: gt`Paused`,
    stopped: gt`Stopped`,
    done: gt`Done`,
  };
  return (
    <Section
      title={<T>Swarms</T>}
      action={
        <Button size="xs" variant="ghost" onClick={() => openNewSwarm(props.projectId)}>
          <PlusIcon />
          <T>New swarm</T>
        </Button>
      }
    >
      {swarms.length === 0 ? (
        <Nothing>
          <T>Several agents can work on one goal here, talking on one board.</T>
        </Nothing>
      ) : (
        <ul>
          {swarms.map((swarm) => (
            <li key={swarm.id}>
              <button
                type="button"
                className={ROW_BUTTON}
                title={swarm.goal || undefined}
                onClick={() =>
                  void navigate({
                    to: "/$environmentId/$threadId",
                    params: {
                      environmentId: props.environmentId,
                      threadId: ThreadId.make(roomThreadId(swarm.id)),
                    },
                  })
                }
              >
                <WaypointsIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate" dir={textDirection(swarm.name)}>
                  {swarm.name}
                </span>
                <span className="shrink-0 text-muted-foreground text-xs">
                  {states[swarm.state]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ThreadRow({ thread }: { readonly thread: EnvironmentThreadShell }) {
  const gt = useGT();
  const navigate = useNavigate();
  const localVisit = useUiStateStore(
    (state) =>
      state.threadLastVisitedAtById[
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
      ],
  );
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisit);
  const { status, topStatus } = resolveSidebarThreadStatus(thread, lastVisitedAt, null, gt);
  return (
    <li>
      <button
        type="button"
        className={ROW_BUTTON}
        onClick={() =>
          void navigate({
            to: "/$environmentId/$threadId",
            params: { environmentId: thread.environmentId, threadId: thread.id },
          })
        }
      >
        <MessageSquareIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate" dir={textDirection(thread.title)}>
          {thread.title}
        </span>
        <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
          {topStatus ? (
            <ThreadTopStatusLabel topStatus={topStatus} status={status} thread={thread} />
          ) : (
            <RelativeTimeLabel timestamp={thread.latestUserMessageAt} />
          )}
        </span>
      </button>
    </li>
  );
}

function Goal(props: {
  readonly hub: HubConnection;
  readonly home: ProjectHome;
  readonly take: (home: ProjectHome) => void;
}) {
  const gt = useGT();
  const { hub, home, take } = props;
  /** The edit and the goal it started from, so a goal an agent changed meanwhile is not written over. */
  const [draft, setDraft] = useState<{ readonly text: string; readonly revision: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const given = hasGoal(home.intent);
  const { project, revision } = home;
  const save = () => {
    if (!draft || busy) return;
    setBusy(true);
    setProblem(null);
    void hub
      .call<ProjectHome>("project.home", { project, op: "intent", ...draft })
      .then(
        (saved) => {
          take(saved);
          setDraft(null);
        },
        (error: unknown) => setProblem(reason(error)),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Section
      title={<T>Goal & notes</T>}
      action={
        revision && !draft ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => setDraft({ text: given ? home.intent : GOAL_TEMPLATE, revision })}
          >
            {given ? <T>Edit</T> : <T>Write a goal</T>}
          </Button>
        ) : null
      }
    >
      {draft ? (
        <form
          className="flex flex-col gap-2 px-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <Textarea
            autoFocus
            aria-label={gt`Goal & notes`}
            aria-invalid={problem !== null}
            className="font-mono"
            rows={12}
            value={draft.text}
            onChange={(event) => setDraft({ ...draft, text: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) save();
            }}
          />
          <div className="flex items-center justify-end gap-2">
            {problem ? (
              <span role="alert" className="mr-auto text-destructive-foreground text-sm">
                {problem}
              </span>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setProblem(null);
              }}
            >
              <T>Cancel</T>
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              <T>Save</T>
            </Button>
          </div>
        </form>
      ) : given ? (
        <ChatMarkdown className="px-2.5" text={home.intent} cwd={home.root} />
      ) : (
        <Nothing>
          <T>No goal yet.</T>
        </Nothing>
      )}
    </Section>
  );
}

function Files(props: {
  readonly home: ProjectHome;
  readonly open: (kind: "board" | "mech", file: string) => void;
}) {
  const { home, open } = props;
  return (
    <>
      {home.boards.length > 0 ? (
        <Section title={<T>Boards</T>}>
          <ul>
            {home.boards.map((board) => (
              <li key={board}>
                <button type="button" className={ROW_BUTTON} onClick={() => open("board", board)}>
                  <CircuitBoardIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{board}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {home.mech.length > 0 ? (
        <Section title={<T>Mechanical</T>}>
          <ul>
            {home.mech.map((part, index) => (
              <li key={part.path}>
                <button
                  type="button"
                  className={ROW_BUTTON}
                  title={part.path}
                  onClick={() => open("mech", part.path)}
                >
                  <WrenchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate">{part.name}</span>
                  {index === 0 && home.mech.length > 1 ? (
                    <Badge variant="outline" size="sm">
                      <T>Assembly</T>
                    </Badge>
                  ) : null}
                  <span className="ml-auto shrink-0 text-muted-foreground text-xs tabular-nums">
                    {formatBytes(part.size)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

function ToOrder({ home }: { readonly home: ProjectHome }) {
  const gt = useGT();
  if (home.parts.length === 0) return null;
  return (
    <Section title={<T>To order</T>}>
      <ul>
        {home.parts.map((part) => (
          <li key={`${part.path}\n${part.name}`} className={ROW}>
            <span className="min-w-0 truncate">{part.name || part.path}</span>
            <Badge variant="outline" size="sm">
              {part.kind}
            </Badge>
            <span className="ml-auto min-w-0 truncate font-mono text-muted-foreground text-xs">
              {part.path}
            </span>
          </li>
        ))}
      </ul>
      {home.leadDays > 0 ? (
        <Nothing>
          {gt`Lead time: ${plural(
            { count: home.leadDays },
            {
              one: part`${{ count: home.leadDays }} day`,
              other: part`${{ count: home.leadDays }} days`,
            },
          )}`}
        </Nothing>
      ) : null}
      {home.warnings.map((warning) => (
        <p key={warning} className="flex gap-2 px-2.5 py-1 text-sm text-warning-foreground">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {warning}
        </p>
      ))}
    </Section>
  );
}

/** The page of a project the hub no longer has. */
export function NoSuchProject() {
  return (
    <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader electron={isElectron} />
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyTitle>
            <T>Project not found</T>
          </EmptyTitle>
          <EmptyDescription>
            <T>It is no longer in Backplane. Its files stay on disk.</T>
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </SidebarInset>
  );
}
