/**
 * Pure mappings from the hub's data/1 rows to the records this UI draws.
 * Nothing here reads a clock, a socket or storage, so every rule is testable on its own.
 */
import {
  defaultInstanceIdForDriver,
  EventId,
  MessageId,
  NodeId,
  PlanId,
  ProjectId,
  ProviderDriverKind,
  ProviderSessionId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
  type ModelSelection,
  type OrchestrationProjectShell,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2PlanArtifact,
  type OrchestrationV2Run,
  type OrchestrationV2RunStatus,
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2ThreadShell,
  type OrchestrationV2TurnItem,
  type ProviderInstanceId,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type RuntimeMode,
  type ServerProvider,
  EnvironmentId,
  ProjectIconColor,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";

import { attachmentsOf } from "./attachments.ts";
import { CREW_PROJECT_ID, roomOfThread, roomThreadId } from "./crew.ts";
import { gitNote } from "./push.ts";
import type { HubAgent, HubAsk, HubChoice, HubEntry, HubProject, HubThread } from "./hub.ts";
import { incomingMessage } from "./messageContext.ts";

/** The hub names an agent's own default with an empty string; selections here need a name. */
export const DEFAULT_CHOICE = "default";
const HUB_PROVIDER_TO_DRIVER: Readonly<Record<string, string>> = { claude: "claudeAgent" };
const DRIVER_TO_HUB_PROVIDER: Readonly<Record<string, string>> = { claudeAgent: "claude" };
export const PROVIDER_NAMES: Readonly<Record<string, string>> = {
  claude: "Claude",
  codex: "Codex",
  grok: "Grok",
  muse: "Muse",
  antigravity: "Antigravity",
  opencode: "OpenCode",
  pi: "Pi",
  omp: "Oh My Pi",
};
/** Newest page first: older entries are added in front, so ordinals start well above zero. */
const ORDINAL_BASE = 1_000_000;

const utc = (ms: number) => DateTime.makeUnsafe(ms);
const iso = (ms: number) => new Date(ms).toISOString();

export const driverForHubProvider = (provider: string) =>
  ProviderDriverKind.make(HUB_PROVIDER_TO_DRIVER[provider] ?? provider);
export const instanceForHubProvider = (provider: string): ProviderInstanceId =>
  defaultInstanceIdForDriver(driverForHubProvider(provider));
export const hubProviderForInstance = (instance: string) =>
  DRIVER_TO_HUB_PROVIDER[instance] ?? instance;
export const hubModel = (slug: string) => (slug === DEFAULT_CHOICE ? "" : slug);
export const hubOption = (selection: ModelSelection, id: "effort" | "speed"): string => {
  const value = selection.options?.find((option) => option.id === id)?.value;
  return typeof value === "string" && value !== DEFAULT_CHOICE ? value : "";
};

const RUNTIME_MODES: ReadonlyArray<string> = [
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
];
/**
 * The hub keeps full access as an empty string. A word this build does not know reads as full
 * access too: the label must never promise approvals the agent may not be asking for.
 */
const runtimeMode = (value: string | undefined): RuntimeMode =>
  (RUNTIME_MODES.includes(value ?? "") ? value : "full-access") as RuntimeMode;

export function modelSelectionOf(thread: HubThread): ModelSelection {
  const options: Array<ProviderOptionSelection> = [];
  if (thread.effort) options.push({ id: "effort", value: thread.effort });
  if (thread.speed) options.push({ id: "speed", value: thread.speed });
  return {
    instanceId: instanceForHubProvider(thread.provider),
    model: thread.model || DEFAULT_CHOICE,
    ...(options.length > 0 ? { options } : {}),
  };
}

// Providers

const choices = (list: ReadonlyArray<HubChoice>) =>
  list.map((choice) => ({
    id: choice.value || DEFAULT_CHOICE,
    label: choice.label ? choice.label[0]!.toUpperCase() + choice.label.slice(1) : choice.value,
    ...(choice.value === "" ? { isDefault: true } : {}),
  }));

function modelOptions(agent: HubAgent, model: HubChoice): ReadonlyArray<ProviderOptionDescriptor> {
  const speeds = model.speeds ?? agent.speeds;
  return [
    ...(agent.efforts.length > 1
      ? [
          {
            id: "effort",
            label: "Reasoning",
            type: "select" as const,
            role: "reasoning" as const,
            options: choices(agent.efforts),
          },
        ]
      : []),
    ...(speeds.length > 1
      ? [{ id: "speed", label: "Speed", type: "select" as const, options: choices(speeds) }]
      : []),
  ];
}

/** "Opus 5.5 · claude-opus-5-5" names the model by its first part. */
function modelName(choice: HubChoice): string {
  if (choice.value === "") return "Default";
  return choice.note?.split(" · ")[0]?.trim() || choice.label || choice.value;
}

/** The hub's words for an agent's draft: its own `/` commands and the `$` skills. */
export interface DraftWords {
  readonly commands: ServerProvider["slashCommands"];
  readonly skills: ServerProvider["skills"];
}

export function draftWordsOf(
  commands: ReadonlyArray<{ readonly word: string; readonly desc: string }>,
  skills: ReadonlyArray<{ readonly word: string; readonly detail: string }>,
): DraftWords {
  return {
    commands: commands.map(({ word, desc }) => ({ name: word.slice(1), description: desc })),
    skills: skills.map(({ word, detail }) => ({
      name: word.slice(1),
      path: word,
      enabled: true,
      ...(detail.trim() ? { description: detail.trim() } : {}),
    })),
  };
}

export function providerOf(
  name: string,
  agent: HubAgent,
  checkedAt: number,
  words: DraftWords = { commands: [], skills: [] },
): ServerProvider {
  return {
    instanceId: instanceForHubProvider(name),
    driver: driverForHubProvider(name),
    displayName: PROVIDER_NAMES[name] ?? name,
    enabled: agent.ok,
    installed: agent.ok,
    version: null,
    status: agent.ok ? "ready" : "disabled",
    auth: { status: agent.ok ? "authenticated" : "unknown" },
    checkedAt: iso(checkedAt),
    ...(agent.why ? { message: agent.why } : {}),
    supportedRuntimeModes: ["approval-required", "auto-accept-edits", "auto", "full-access"],
    models: agent.models.map((model) => ({
      slug: model.value || DEFAULT_CHOICE,
      name: modelName(model),
      isCustom: false,
      ...(model.value === "" ? { isDefault: true } : {}),
      capabilities: { optionDescriptors: modelOptions(agent, model) },
    })),
    slashCommands: words.commands,
    skills: words.skills,
  };
}

// Sidebar rows

/** The hub's tint as the UI's palette has it; only the grey goes by another name there. */
export function projectIconColorName(tint: string): ProjectIconColor {
  return Schema.is(ProjectIconColor)(tint) ? tint : "gray";
}

export function projectShellOf(project: HubProject): OrchestrationProjectShell {
  const [host, owner, ...rest] = (project.origin ?? "").split("/");
  const name = rest.join("/");
  return {
    id: ProjectId.make(project.id),
    title: project.title || project.root,
    hasCustomTitle: true,
    workspaceRoot: project.root,
    ...(project.id === CREW_PROJECT_ID
      ? { projectIcon: { kind: "lucide", name: "bot", color: "gray" } }
      : project.icon && {
          projectIcon: {
            kind: "lucide",
            name: project.icon,
            color: projectIconColorName(project.color ?? ""),
          },
        }),
    repositoryIdentity:
      host && owner && name
        ? {
            canonicalKey: project.origin!,
            locator: {
              source: "git-remote",
              remoteName: "origin",
              remoteUrl: `https://${project.origin!}`,
            },
            webUrl: `https://${project.origin!}`,
            rootPath: project.root,
            owner,
            name,
          }
        : null,
    defaultModelSelection: null,
    scripts: [],
    createdAt: iso(project.updatedAt),
    updatedAt: iso(project.updatedAt),
  };
}

const latestRunId = (threadId: string) => RunId.make(`run:latest:${threadId}`);

/** Whether all it waits for is an answer to its proposed plan, which holds up no turn. */
const waitsOnPlan = (thread: HubThread) => thread.planMode?.pending === true && thread.waiting <= 1;

function shellStatus(thread: HubThread): OrchestrationV2ThreadShell["status"] {
  if (thread.state === "working") return "running";
  if (thread.state === "asking") return waitsOnPlan(thread) ? "completed" : "waiting";
  if (thread.state === "failed" || thread.status === "failed") return "failed";
  return thread.status === "finished" ? "completed" : "idle";
}

export interface ThreadShellExtra {
  /** When this browser last showed the thread, unix ms. */
  readonly visitedAt?: number | undefined;
  /** The open thread's own records, whose ids the row must agree with. */
  readonly projection?: OrchestrationV2ThreadProjection | undefined;
}

export function threadShellOf(
  thread: HubThread,
  extra: ThreadShellExtra = {},
): OrchestrationV2ThreadShell {
  const id = ThreadId.make(thread.id);
  const at = utc(thread.updatedAt);
  const run = extra.projection?.runs.at(-1);
  // T3 reads an idle thread that holds a run as one waiting on background work; a stopped turn is simply over.
  const status = shellStatus(thread) === "idle" && run ? "completed" : shellStatus(thread);
  const open = status === "running" || status === "waiting";
  const runId = status === "idle" ? (run?.id ?? null) : (run?.id ?? latestRunId(thread.id));
  const request = extra.projection?.runtimeRequests.find((item) => item.status === "pending");
  const owner = thread.parent || (thread.swarm ? roomThreadId(thread.swarm) : "");
  const parent = owner || thread.forkOf;
  const instance = instanceForHubProvider(thread.provider);
  const planned = thread.planMode?.pending === true;
  return {
    id,
    projectId: ProjectId.make(thread.project),
    title: thread.title || "New thread",
    providerInstanceId: instance,
    modelSelection: modelSelectionOf(thread),
    runtimeMode: runtimeMode(thread.runtime),
    interactionMode: planned || thread.planMode?.interaction === "plan" ? "plan" : "default",
    branch: thread.branch || null,
    worktreePath: thread.worktree || null,
    activeProviderThreadId: null,
    lineage: {
      rootThreadId: ThreadId.make(parent || thread.id),
      parentThreadId: parent ? ThreadId.make(parent) : null,
      relationshipToParent: parent ? (owner ? "subagent" : "fork") : null,
    },
    forkedFrom: null,
    createdBy: "user",
    creationSource: "web",
    latestRunId: runId,
    latestRunStartedAt: runId ? (run?.startedAt ?? at) : null,
    latestRunCompletedAt: runId && !open ? at : null,
    activeRunId: open ? runId : null,
    status,
    pendingRuntimeRequest:
      thread.waiting > (planned ? 1 : 0)
        ? {
            id: request?.id ?? RuntimeRequestId.make(`pending:${thread.id}`),
            kind: request?.kind ?? "user_input",
            createdAt: request?.createdAt ?? at,
          }
        : null,
    latestVisibleMessage: thread.preview
      ? {
          id: MessageId.make(`preview:${thread.id}`),
          role: "assistant",
          text: thread.preview,
          updatedAt: at,
        }
      : null,
    latestUserMessageAt: thread.preview ? at : null,
    hasActionableProposedPlan: planned,
    pendingBackgroundTasks: [],
    providerInstanceHistory: [instance],
    itemCount: extra.projection?.turnItems.length ?? 0,
    visibleItemCount: extra.projection?.visibleTurnItems.length ?? 0,
    createdAt: at,
    updatedAt: at,
    archivedAt: thread.archived ? at : null,
    ...(thread.snoozedUntil === undefined
      ? {}
      : { snoozedUntil: utc(thread.snoozedUntil), snoozedAt: at }),
    settledOverride: thread.settled ? "settled" : null,
    settledAt: thread.settled ? utc(thread.settledAt || thread.updatedAt) : null,
    pinnedAt: thread.pinned ? at : null,
    pinOrderKey: thread.pinned ? String(thread.pinOrder ?? 0).padStart(6, "0") : null,
    lastVisitedAt: extra.visitedAt === undefined ? null : utc(extra.visitedAt),
    deletedAt: null,
  };
}

// The open thread

const COMMAND_TOOLS = /^(bash|shell|exec|exec_command|local_shell|command|run_command|terminal)/iu;
const FILE_TOOLS = /^(edit|multiedit|write|notebookedit|apply_patch|file_change|create_file)/iu;
const SEARCH_TOOLS = /^(grep|glob|search|find_files|codebase_search)/iu;
const WEB_TOOLS = /^(websearch|web_search)/iu;

const toolStatus = (state: "running" | "done" | "failed"): OrchestrationV2TurnItem["status"] =>
  state === "running" ? "running" : state === "failed" ? "failed" : "completed";

const isVisible = (entry: HubEntry) => entry.agentOnly !== true && entry.live !== true;
/** Whether a turn begins here: the person's message, or one an agent was sent by someone else. */
/** Drawn as a card of its own: no step of the turn around it, and never its answer. */
const isCard = (entry: HubEntry) => entry.kind === "handoff" || entry.kind === "term";
const startsTurn = (entry: HubEntry) => entry.kind === "user" || entry.incoming === true;
const runIdFor = (entry: HubEntry) => RunId.make(`run:${entry.id}`);
const requestIdFor = (ask: HubAsk) => RuntimeRequestId.make(ask.id);
const isApproval = (ask: HubAsk) => ask.kind === "approval";
const isPlan = (ask: HubAsk) => ask.kind === "plan";
const planIdOf = (ask: HubAsk) => PlanId.make(`plan:${ask.id}`);

function runStatus(thread: HubThread, isLatest: boolean): OrchestrationV2RunStatus {
  if (!isLatest) return "completed";
  if (thread.state === "working") return "running";
  if (thread.state === "asking") return waitsOnPlan(thread) ? "completed" : "waiting";
  return thread.state === "failed" ? "failed" : "completed";
}

/** A message's text with its chips and files; what an agent says carries neither. */
function messageBodyOf(entry: HubEntry, environmentId: EnvironmentId, threadId: ThreadId) {
  if (!startsTurn(entry)) return { text: entry.text, attachments: [] };
  const attachments = attachmentsOf(entry);
  return { ...incomingMessage(entry, attachments, { environmentId, threadId }), attachments };
}

interface ItemContext {
  readonly message: ReturnType<typeof messageBodyOf>;
  readonly threadId: ThreadId;
  readonly runId: RunId | null;
  readonly ordinal: number;
}

/** Who an incoming message is from, in the hub's words ("Rex in #Layout review"). */
const senderOf = (entry: HubEntry) => ({
  environmentId: EnvironmentId.make("backplane"),
  threadId: ThreadId.make("sender"),
  title: (entry.label ?? "").replace(/^From /u, ""),
});

function turnItemOf(entry: HubEntry, context: ItemContext): OrchestrationV2TurnItem {
  const at = utc(entry.at);
  const base = {
    id: TurnItemId.make(entry.id),
    threadId: context.threadId,
    runId: context.runId,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: context.ordinal,
    status: "completed" as const,
    title: null,
    startedAt: at,
    completedAt: at,
    updatedAt: at,
  };
  if (entry.incoming) {
    return {
      ...base,
      type: "user_message",
      createdBy: "agent",
      creationSource: "provider",
      linkedSender: senderOf(entry),
      messageId: MessageId.make(entry.id),
      inputIntent: "turn_start",
      ...context.message,
    };
  }
  switch (entry.kind) {
    case "user":
      return {
        ...base,
        type: "user_message",
        createdBy: "user",
        creationSource: "web",
        messageId: MessageId.make(entry.id),
        inputIntent: "turn_start",
        ...context.message,
      };
    case "assistant":
    case "handoff":
    case "term":
      return {
        ...base,
        type: "assistant_message",
        messageId: MessageId.make(entry.id),
        text: entry.text,
        streaming: false,
      };
    case "tool":
      return toolItemOf(entry, base);
    case "ask":
      return entry.ask ? askItemOf(entry.ask, base) : noticeOf(entry, base);
    default:
      return noticeOf(entry, base);
  }
}

type ItemBase = Omit<
  Extract<OrchestrationV2TurnItem, { readonly type: "reasoning" }>,
  "type" | "text" | "streaming" | "textOmitted" | "status"
> & { readonly status: OrchestrationV2TurnItem["status"] };

function noticeOf(entry: HubEntry, base: ItemBase): OrchestrationV2TurnItem {
  if (entry.tone === "thinking") {
    return { ...base, type: "reasoning", text: entry.text, streaming: false };
  }
  const level =
    entry.tone === "error" || entry.tone === "bad"
      ? "error"
      : entry.tone === "warn"
        ? "warning"
        : "info";
  // A design change's text is its record for the compare view; its label is what it says.
  const message =
    entry.kind === "step"
      ? entry.label || "Design change"
      : entry.label === "git"
        ? gitNote(entry.text)
        : entry.text;
  return { ...base, type: "system_notice", message, level };
}

function toolItemOf(entry: HubEntry, base: ItemBase): OrchestrationV2TurnItem {
  const name = entry.tool?.name || "Tool";
  const summary = entry.tool?.summary || entry.text;
  const status = toolStatus(entry.tool?.state ?? "done");
  const item = { ...base, status, completedAt: status === "running" ? null : base.completedAt };
  if (COMMAND_TOOLS.test(name)) return { ...item, type: "command_execution", input: summary };
  if (FILE_TOOLS.test(name) && summary.trim()) {
    return { ...item, type: "file_change", fileName: summary.trim() };
  }
  if (SEARCH_TOOLS.test(name)) return { ...item, type: "file_search", pattern: summary };
  if (WEB_TOOLS.test(name)) return { ...item, type: "web_search", patterns: [summary] };
  return {
    ...item,
    title: toolTitle(name, summary),
    type: "dynamic_tool",
    toolName: name,
    input: {},
  };
}

/** A tool's own name in words, then what it worked on: "viewer show · board.kicad_pcb". */
const toolTitle = (name: string, summary: string): string => {
  const said = name.replaceAll("_", " ");
  return summary ? `${said} · ${summary}` : said;
};

function askItemOf(ask: HubAsk, base: ItemBase): OrchestrationV2TurnItem {
  const open = ask.state === "open";
  if (isPlan(ask)) {
    return {
      ...base,
      type: "proposed_plan",
      planId: planIdOf(ask),
      markdown: ask.question,
      streaming: false,
    };
  }
  const item = {
    ...base,
    status: open ? ("waiting" as const) : ("completed" as const),
    completedAt: open ? null : base.completedAt,
    requestId: requestIdFor(ask),
  };
  if (isApproval(ask)) {
    return { ...item, type: "approval_request", requestKind: "command", prompt: ask.question };
  }
  const header = ask.head?.split(" · ").at(-1)?.trim() || "Question";
  return {
    ...item,
    type: "user_input_request",
    questions: [
      {
        id: ask.id,
        header,
        question: ask.question || header,
        options: (ask.options ?? []).map((option) => ({
          label: option.label || option.id,
          description: option.description || option.label || option.id,
          value: option.id,
        })),
        allowCustomAnswer: ask.allowOther ?? (ask.options ?? []).length === 0,
      },
    ],
  };
}

/** The hub asks about a plan; T3 shows it as a card of its own. */
function planOf(
  ask: HubAsk,
  owner: Pick<OrchestrationV2PlanArtifact, "threadId" | "runId">,
): OrchestrationV2PlanArtifact {
  return {
    ...owner,
    id: planIdOf(ask),
    nodeId: NodeId.make(`node:ask:${ask.id}`),
    kind: "proposed_plan",
    status: ask.state === "open" ? "active" : "completed",
    markdown: ask.question,
  };
}

function runtimeRequestOf(entry: HubEntry, ask: HubAsk): OrchestrationV2RuntimeRequest {
  const open = ask.state === "open";
  const at = utc(entry.at);
  return {
    id: requestIdFor(ask),
    nodeId: NodeId.make(`node:${entry.id}`),
    providerTurnId: null,
    nativeRequestRef: null,
    kind: isApproval(ask) ? "command" : "user_input",
    status: open ? "pending" : "resolved",
    responseCapability: {
      type: "live",
      providerSessionId: ProviderSessionId.make(`hub:${ask.id}`),
    },
    createdAt: at,
    resolvedAt: open ? null : at,
    ...(!open && ask.answered !== undefined && !isApproval(ask)
      ? { answers: { [ask.id]: ask.answered } }
      : {}),
  };
}

function appThreadOf(thread: HubThread): OrchestrationV2ThreadProjection["thread"] {
  const shell = threadShellOf(thread);
  return {
    id: shell.id,
    projectId: shell.projectId,
    title: shell.title,
    providerInstanceId: shell.providerInstanceId,
    modelSelection: shell.modelSelection,
    runtimeMode: shell.runtimeMode,
    interactionMode: shell.interactionMode,
    branch: shell.branch,
    worktreePath: shell.worktreePath,
    activeProviderThreadId: null,
    lineage: shell.lineage,
    forkedFrom: null,
    createdBy: shell.createdBy,
    creationSource: shell.creationSource,
    createdAt: shell.createdAt,
    updatedAt: shell.updatedAt,
    archivedAt: shell.archivedAt,
    settledOverride: shell.settledOverride,
    settledAt: shell.settledAt,
    pinnedAt: shell.pinnedAt,
    pinOrderKey: shell.pinOrderKey,
    lastVisitedAt: null,
    deletedAt: null,
  };
}

/** The hub's note of an answer, while the question it answers is still shown with that answer. */
const repeatsAnswer = (entry: HubEntry, entries: ReadonlyArray<HubEntry>) =>
  entry.kind === "note" &&
  entry.label === "answer" &&
  entries.some(
    ({ ask }) => ask?.answered !== undefined && entry.text.endsWith(`\u2192 ${ask.answered}`),
  );

/**
 * Whether a message only the agent reads woke it, such as the hub's word that a secret was saved.
 * One that comes while a turn works joins that turn, so the turn before has to have answered.
 */
function wakesAgent(entries: ReadonlyArray<HubEntry>, index: number): boolean {
  const entry = entries[index]!;
  if (entry.agentOnly !== true || entry.kind !== "user") return false;
  return entries.slice(0, index).findLast(isVisible)?.kind === "assistant";
}

/**
 * The whole thread, from its row and its entries oldest to newest. Each message the person
 * sent starts a run, and what follows belongs to it. `firstIndex` is how many entries were
 * later added in front of the first page, so an entry keeps its ordinal as history loads.
 */
export function projectionOf(
  thread: HubThread,
  entries: ReadonlyArray<HubEntry>,
  {
    firstIndex = 0,
    environmentId = EnvironmentId.make("backplane"),
  }: { readonly firstIndex?: number; readonly environmentId?: EnvironmentId } = {},
): OrchestrationV2ThreadProjection {
  const threadId = ThreadId.make(thread.id);
  const selection = modelSelectionOf(thread);
  const inRoom = roomOfThread(thread.id) !== null;
  const startsRunAt = (entry: HubEntry, index: number) =>
    (isVisible(entry) && startsTurn(entry)) || (!inRoom && wakesAgent(entries, index));
  const lastStart = entries.findLast(startsRunAt);
  const runs: Array<OrchestrationV2Run> = [];
  const messages: Array<OrchestrationV2ConversationMessage> = [];
  const turnItems: Array<OrchestrationV2TurnItem> = [];
  const runtimeRequests: Array<OrchestrationV2RuntimeRequest> = [];
  const plans: Array<OrchestrationV2PlanArtifact> = [];
  let runId: RunId | null = null;

  entries.forEach((entry, index) => {
    const startsRun = startsRunAt(entry, index);
    if (!startsRun && (!isVisible(entry) || repeatsAnswer(entry, entries))) return;
    const ordinal = ORDINAL_BASE - firstIndex + index;
    const at = utc(entry.at);
    if (startsRun) {
      runId = runIdFor(entry);
      const status = runStatus(thread, entry === lastStart);
      runs.push({
        id: runId,
        threadId,
        ordinal,
        providerInstanceId: selection.instanceId,
        modelSelection: selection,
        providerThreadId: null,
        userMessageId: MessageId.make(entry.id),
        rootNodeId: null,
        activeAttemptId: null,
        status,
        requestedAt: at,
        startedAt: at,
        completedAt: status === "running" || status === "waiting" ? null : at,
        checkpointId: null,
        contextHandoffId: null,
      });
    } else if (inRoom) {
      // Each bot speaks for itself: as steps of one turn, all but the last would fold away.
      runId = null;
    } else if (runId !== null) {
      const run = runs.at(-1)!;
      if (run.completedAt !== null) runs[runs.length - 1] = { ...run, completedAt: at };
    }
    if (!isVisible(entry)) return;
    const starts = startsTurn(entry);
    const message = messageBodyOf(entry, environmentId, threadId);
    const entryRunId = isCard(entry) ? null : runId;
    if (starts || entry.kind === "assistant" || isCard(entry)) {
      messages.push({
        id: MessageId.make(entry.id),
        threadId,
        runId: entryRunId,
        nodeId: null,
        role: starts ? "user" : "assistant",
        ...message,
        streaming: false,
        createdBy: entry.kind === "user" ? "user" : "agent",
        creationSource: entry.kind === "user" ? "web" : "provider",
        ...(entry.incoming && { linkedSender: senderOf(entry) }),
        createdAt: at,
        updatedAt: at,
      });
    }
    if (entry.kind === "ask" && entry.ask) {
      if (isPlan(entry.ask)) plans.push(planOf(entry.ask, { threadId, runId: entryRunId }));
      else runtimeRequests.push(runtimeRequestOf(entry, entry.ask));
    }
    turnItems.push(turnItemOf(entry, { message, threadId, runId: entryRunId, ordinal }));
  });

  return {
    thread: appThreadOf(thread),
    runs,
    attempts: [],
    nodes: [],
    subagents: [],
    providerSessions: [],
    providerThreads: [],
    providerTurns: [],
    runtimeRequests,
    messages,
    plans,
    turnItems,
    checkpointScopes: [],
    checkpoints: [],
    contextHandoffs: [],
    contextTransfers: [],
    visibleTurnItems: turnItems.map((item, position) => ({
      position,
      visibility: "local",
      sourceThreadId: threadId,
      sourceItemId: item.id,
      item,
    })),
    updatedAt: utc(thread.updatedAt),
  };
}

type EventBody = OrchestrationV2DomainEvent extends infer E
  ? E extends OrchestrationV2DomainEvent
    ? Pick<E, "type" | "payload">
    : never
  : never;

const changed = <T extends { readonly id: string }>(
  before: ReadonlyArray<T>,
  after: ReadonlyArray<T>,
): ReadonlyArray<T> => {
  const known = new Map(before.map((item) => [item.id, JSON.stringify(item)]));
  return after.filter((item) => known.get(item.id) !== JSON.stringify(item));
};

/**
 * What changed between two readings of a thread, as the events the UI applies, or null when
 * entries went away or moved and only a fresh snapshot can say so.
 */
export function eventsBetween(
  before: OrchestrationV2ThreadProjection,
  after: OrchestrationV2ThreadProjection,
  eventId: () => string,
): ReadonlyArray<OrchestrationV2DomainEvent> | null {
  const moved = before.turnItems.some((item, index) => item.id !== after.turnItems[index]?.id);
  if (moved) return null;
  const bodies: Array<EventBody> = [];
  if (JSON.stringify(before.thread) !== JSON.stringify(after.thread)) {
    bodies.push({ type: "thread.metadata-updated", payload: after.thread });
  }
  // The run goes first: an item of a run the UI has not heard of would have no turn to sit in.
  for (const payload of changed(before.runs, after.runs)) {
    const isNew = !before.runs.some((run) => run.id === payload.id);
    bodies.push({ type: isNew ? "run.created" : "run.updated", payload });
  }
  for (const payload of changed(before.messages, after.messages)) {
    bodies.push({ type: "message.updated", payload });
  }
  for (const payload of changed(before.turnItems, after.turnItems)) {
    bodies.push({ type: "turn-item.updated", payload });
  }
  for (const payload of changed(before.runtimeRequests, after.runtimeRequests)) {
    bodies.push({ type: "runtime-request.updated", payload });
  }
  for (const payload of changed(before.plans, after.plans)) {
    bodies.push({ type: "plan.updated", payload });
  }
  return bodies.map(
    (body) =>
      ({
        ...body,
        id: EventId.make(eventId()),
        threadId: after.thread.id,
        occurredAt: after.updatedAt,
      }) as OrchestrationV2DomainEvent,
  );
}

/** The hub's answer word for a decision made on an approval card. */
export function hubDecision(ask: HubAsk | undefined, decision: string): string {
  const offered = new Set((ask?.options ?? []).map((option) => option.id));
  const wanted =
    decision === "acceptForSession" || decision === "acceptAlways"
      ? ["session", "accept"]
      : decision === "accept"
        ? ["accept"]
        : ["decline"];
  return wanted.find((id) => offered.has(id)) ?? wanted[0]!;
}

/** One question a card, so the answer is that question's value; several picks are one line. */
export function hubAnswer(answers: Readonly<Record<string, unknown>> | undefined): string {
  const value = Object.values(answers ?? {})[0];
  return Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : "";
}
