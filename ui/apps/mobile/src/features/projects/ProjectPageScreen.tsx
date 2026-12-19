/** A project's own page: its boards and models, its goal, the parts to order and its threads. */
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { showFile } from "@t3tools/backplane/hardware/shownFile";
import type { HubConnection } from "@t3tools/backplane/hub";
import { roomThreadId } from "@t3tools/backplane/crew";
import { hasGoal, type ProjectHome, type Unpushed } from "@t3tools/backplane/projectHome";
import { startOrder } from "@t3tools/backplane/threadPanels";
import { projectHomeThread } from "@t3tools/backplane/views";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { ProjectId, ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { part, plural, useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppBar } from "../../components/ui/AppBar";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { ErrorBanner } from "../../components/ui/ErrorBanner";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListRow } from "../../components/ui/ListRow";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ListSection } from "../../components/ui/ListSection";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { relativeTime } from "../../lib/time";
import { uuidv4 } from "../../lib/uuid";
import { useProject, useVisibleThreadShells } from "../../state/entities";
import { CrewRowIcon } from "../crew/CrewRowIcon";
import { useCrew } from "../crew/useCrew";
import { HardwareViewsButton } from "../hardware/HardwareViewsButton";
import { useHardwareViews } from "../hardware/useHardwareViews";
import { HubMarkdown } from "../threads/hub/HubMarkdown";
import { showRefusal } from "../threads/hub/refused";
import { resolveThreadListRowStatus } from "../threads/threadList";
import { threadRowStatusLabel } from "../threads/thread-list-items";
import { useWorkspaceBackNavigation } from "../threads/useWorkspaceBackNavigation";
import { projectThreads } from "./projectThreads";
import { useProjectHome } from "./useProjectHome";

type ProjectParams = { readonly environmentId: EnvironmentId; readonly projectId: string };

const SETTLED_SHOWN = 5;

export function ProjectPageScreen({ route }: StaticScreenProps<ProjectParams>) {
  const gt = useGT();
  const navigation = useNavigation();
  const goBack = useWorkspaceBackNavigation();
  const { environmentId, projectId } = route.params;
  const project = useProject({ environmentId, projectId: ProjectId.make(projectId) });
  const page = useProjectHome(environmentId, projectId);
  const { hub, home, offer, unpushed, readme, problem } = page;
  const [ordering, setOrdering] = useState(false);
  const stage = projectHomeThread(projectId);
  // Drilling in from here pushes, so Back returns to the project.
  const openThread = (id: string) =>
    navigation.dispatch(
      StackActions.push("Thread", { environmentId, threadId: ThreadId.make(id) }),
    );
  if (!project) {
    return (
      <View collapsable={false} className="flex-1 bg-sheet">
        <AppBar title={gt`Project`} onBackToList={goBack} hideBottomBorder />
        <ScreenContent>
          <View className="flex-1 justify-center">
            <EmptyState
              variant="plain"
              title={gt`Project not found`}
              detail={gt`It is no longer in Backplane. Its files stay on disk.`}
            />
          </View>
        </ScreenContent>
      </View>
    );
  }
  const newThread = () =>
    navigation.dispatch(
      StackActions.push("Thread", {
        draft: {
          requestId: uuidv4(),
          environmentId: String(environmentId),
          projectId,
          title: project.title,
        },
      }),
    );
  const order = (thread: string) => {
    if (!hub) return;
    setOrdering(true);
    void startOrder(hub, thread)
      .then(openThread, showRefusal(gt`Could not start the order`))
      .finally(() => setOrdering(false));
  };
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <AppBar
        title={project.title}
        onBackToList={goBack}
        hideBottomBorder
        actions={[
          {
            accessibilityLabel: gt`Edit project`,
            icon: "pencil",
            onPress: () => navigation.navigate("EditProject", { environmentId, projectId }),
          },
          {
            accessibilityLabel: gt`New thread`,
            icon: "square.and.pencil",
            onPress: newThread,
          },
        ]}
      />
      <ScreenContent>
        <ScreenScrollView
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerClassName="gap-6 px-5 pt-2 pb-10"
        >
          <View className="gap-3">
            <Text selectable className="px-2 font-mono text-xs text-foreground-muted">
              {project.workspaceRoot}
            </Text>
            <View className="flex-row">
              <HardwareViewsButton environmentId={environmentId} threadId={stage} />
            </View>
          </View>
          {unpushed ? (
            <UnpushedLine hub={hub} project={projectId} unpushed={unpushed} read={page.read} />
          ) : null}
          {problem ? (
            <View className="gap-3">
              <ErrorBanner message={problem} />
              <Button label={gt`Try again`} size="compact" onPress={page.read} />
            </View>
          ) : null}
          {home ? (
            <>
              <Files environmentId={environmentId} stage={stage} home={home} />
              <Goal environmentId={environmentId} stage={stage} home={home} />
              <ToOrder home={home} />
            </>
          ) : problem ? null : (
            <AppActivityIndicator colorClassName="accent-icon-muted" />
          )}
          {offer ? (
            <ListSection>
              <ListActionRow
                icon="cart"
                label={offer.label}
                description={offer.tip}
                loading={ordering}
                onPress={() => order(offer.thread)}
              />
            </ListSection>
          ) : null}
          <Threads environmentId={environmentId} projectId={projectId} open={openThread} />
          <Swarms environmentId={environmentId} projectId={projectId} open={openThread} />
          {home?.readme && readme ? (
            <ListSection title={home.readme}>
              <View className="px-4 py-3">
                <HubMarkdown environmentId={environmentId} thread={stage} text={readme} />
              </View>
            </ListSection>
          ) : null}
        </ScreenScrollView>
      </ScreenContent>
    </View>
  );
}

/** Commits the project's own checkout has that its remote does not, such as saved design files. */
function UnpushedLine(props: {
  readonly hub: HubConnection | undefined;
  readonly project: string;
  readonly unpushed: Unpushed;
  readonly read: () => void;
}) {
  const gt = useGT();
  const { count, upstream } = props.unpushed;
  const [pushing, setPushing] = useState(false);
  const push = () => {
    setPushing(true);
    void props.hub
      ?.call("project.push", { project: props.project })
      .then(props.read, showRefusal(gt`Could not push`))
      .finally(() => setPushing(false));
  };
  return (
    <ListSection>
      <ListActionRow
        icon="arrow.up"
        label={gt({ context: "verb, sends saved changes to the remote" })`Push`}
        description={gt`${plural(
          { count },
          {
            one: part`${{ count }} saved change not sent to ${{ upstream }}`,
            other: part`${{ count }} saved changes not sent to ${{ upstream }}`,
          },
        )}`}
        loading={pushing}
        disabled={!props.hub}
        onPress={push}
      />
    </ListSection>
  );
}

function Files(props: {
  readonly environmentId: EnvironmentId;
  readonly stage: string;
  readonly home: ProjectHome;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, stage, home } = props;
  const views = useHardwareViews(environmentId, stage) ?? [];
  const row = (kind: "board" | "mech", path: string, label: string, detail?: string) => {
    const content = {
      label,
      icon: kind === "board" ? ("cpu" as const) : ("cube" as const),
      ...(detail === undefined ? {} : { detail }),
    };
    if (!views.includes(kind)) {
      return <ListRowLayout key={path} {...content} />;
    }
    return (
      <ListRow
        key={path}
        {...content}
        onPress={() => {
          showFile(stage, kind, path);
          navigation.navigate("ThreadHardware", { environmentId, threadId: stage, view: kind });
        }}
      />
    );
  };
  return (
    <>
      {home.boards.length > 0 ? (
        <ListSection title={gt`Boards`}>
          {home.boards.map((board) => row("board", board, board))}
        </ListSection>
      ) : null}
      {home.mech.length > 0 ? (
        <ListSection title={gt`Mechanical`}>
          {home.mech.map((model, index) =>
            row(
              "mech",
              model.path,
              model.name,
              [
                // Biggest first.
                index === 0 && home.mech.length > 1 ? gt`Assembly` : null,
                formatBytes(model.size),
              ]
                .filter(Boolean)
                .join(" · "),
            ),
          )}
        </ListSection>
      ) : null}
    </>
  );
}

function Goal(props: {
  readonly environmentId: EnvironmentId;
  readonly stage: string;
  readonly home: ProjectHome;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, home } = props;
  const given = hasGoal(home.intent);
  if (!given && !home.revision) return null;
  return (
    <ListSection title={gt`Goal & notes`}>
      {given ? (
        <View className="px-4 py-3">
          <HubMarkdown environmentId={environmentId} thread={props.stage} text={home.intent} />
        </View>
      ) : null}
      {home.revision ? (
        <ListActionRow
          icon="pencil"
          label={given ? gt`Edit goal & notes` : gt`Write a goal`}
          onPress={() =>
            navigation.navigate("ProjectGoal", { environmentId, projectId: home.project })
          }
        />
      ) : null}
    </ListSection>
  );
}

function ToOrder({ home }: { readonly home: ProjectHome }) {
  const gt = useGT();
  if (home.parts.length === 0) return null;
  return (
    <View className="gap-2">
      <ListSection
        title={gt`To order`}
        {...(home.leadDays > 0
          ? {
              footer: gt`Lead time: ${plural(
                { count: home.leadDays },
                {
                  one: part`${{ count: home.leadDays }} day`,
                  other: part`${{ count: home.leadDays }} days`,
                },
              )}`,
            }
          : {})}
      >
        {home.parts.map((item) => (
          <ListRowLayout
            key={`${item.path}\n${item.name}`}
            label={item.name || item.path}
            detail={item.kind}
            {...(item.name ? { description: item.path } : {})}
          />
        ))}
      </ListSection>
      {home.warnings.map((warning) => (
        <View key={warning} className="flex-row gap-2 px-4">
          <SymbolView
            name="exclamationmark.triangle"
            size={15}
            tintColorClassName="accent-warning-foreground"
          />
          <Text textRole="footnote" className="min-w-0 flex-1 text-warning-foreground">
            {warning}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Threads(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: string;
  readonly open: (thread: string) => void;
}) {
  const gt = useGT();
  const [all, setAll] = useState(false);
  const { open, settled } = projectThreads(
    useVisibleThreadShells(),
    props.environmentId,
    props.projectId,
  );
  const rest = settled.length - SETTLED_SHOWN;
  return (
    <>
      <ListSection title={gt`Threads`}>
        {open.length === 0 ? (
          <Text className="px-4 py-3 text-sm text-foreground-muted">{gt`No open threads.`}</Text>
        ) : (
          open.map((thread) => <ThreadRow key={thread.id} thread={thread} open={props.open} />)
        )}
      </ListSection>
      {settled.length > 0 ? (
        <ListSection title={gt`Settled`}>
          {settled.slice(0, all ? undefined : SETTLED_SHOWN).map((thread) => (
            <ThreadRow key={thread.id} thread={thread} open={props.open} />
          ))}
          {rest > 0 ? (
            <ListActionRow
              label={all ? gt`Show fewer` : gt`Show ${{ count: rest }} more`}
              onPress={() => setAll(!all)}
            />
          ) : null}
        </ListSection>
      ) : null}
    </>
  );
}

function ThreadRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly open: (thread: string) => void;
}) {
  const messages = useMessages();
  const { thread } = props;
  const status = threadRowStatusLabel(resolveThreadListRowStatus(thread), {
    goalActive: thread.goal?.status === "active",
    unread: false,
  });
  const said = status?.label ? messages(status.label) : null;
  const at = thread.latestUserMessageAt;
  const detail = said ?? (at ? relativeTime(at, undefined, messages) : null);
  return (
    <ListRow
      label={thread.title}
      {...(detail ? { detail } : {})}
      onPress={() => props.open(thread.id)}
    />
  );
}

/** The project's swarms, the ones that ended included: their boards stay. */
function Swarms(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: string;
  readonly open: (thread: string) => void;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, projectId } = props;
  const swarms = useCrew(environmentId).swarms.filter((swarm) => swarm.project === projectId);
  const states = {
    active: gt({ context: "state of a swarm" })`Running`,
    paused: gt({ context: "state of a swarm" })`Paused`,
    stopped: gt({ context: "state of a swarm" })`Stopped`,
    done: gt({ context: "state of a swarm" })`Done`,
  };
  return (
    <ListSection
      title={gt`Swarms`}
      footer={gt`Several agents can work on one goal here, talking on one board.`}
    >
      {swarms.map((swarm) => (
        <ListRow
          key={swarm.id}
          leading={
            <CrewRowIcon
              environmentId={environmentId}
              thread={roomThreadId(swarm.id)}
              status="ready"
              size={24}
            />
          }
          label={swarm.name}
          detail={states[swarm.state]}
          onPress={() => props.open(roomThreadId(swarm.id))}
        />
      ))}
      <ListActionRow
        icon="plus"
        label={gt`New swarm`}
        onPress={() => navigation.navigate("NewSwarm", { environmentId, projectId })}
      />
    </ListSection>
  );
}
