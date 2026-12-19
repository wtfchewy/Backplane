/** The UI's thread commands, as the hub's requests. */
import type {
  ChatAttachment,
  OrchestrationMessageContext,
  OrchestrationV2Command,
} from "@t3tools/contracts";

import { attachmentLines } from "./attachments.ts";
import { postToRoom, roomOfThread } from "./crew.ts";
import { postToSwarm } from "./swarm.ts";
import type { HubEntry, HubProject, HubThread } from "./hub.ts";
import { hubAnswer, hubDecision, hubModel, hubOption, hubProviderForInstance } from "./map.ts";
import { outgoingMessage, threadsNamedIn } from "./messageContext.ts";
import { planNewThread } from "./plan.ts";
import type { HubStore } from "./store.ts";

export class UnsupportedCommandError extends Error {
  override readonly name = "UnsupportedCommandError";
}

type Act =
  | "pin"
  | "unpin"
  | "settle"
  | "unsettle"
  | "snooze"
  | "delete"
  | "rename"
  | "retitle"
  | "fork";

const THREAD_ACTS: Partial<Record<OrchestrationV2Command["type"], Act>> = {
  "thread.delete": "delete",
  "thread.settle": "settle",
  "thread.unsettle": "unsettle",
  "thread.pin": "pin",
  "thread.unpin": "unpin",
};

/** A model writes the title. */
const TITLE_TIMEOUT_MS = 60_000;
const MENTION_LIMIT = 50;

async function act(
  store: HubStore,
  thread: string,
  action: Act,
  extra: Record<string, unknown> = {},
  timeoutMs?: number,
): Promise<void> {
  const reply = await store.hub.call<{ readonly thread?: HubThread }>(
    "thread.act",
    { thread, action, ...extra },
    timeoutMs,
  );
  if (action === "delete") store.removeThread(thread);
  else if (reply.thread) store.putThread(reply.thread);
}

/** The hub's own words for the threads a message names. */
async function threadWords(
  store: HubStore,
  context: OrchestrationMessageContext | undefined,
): Promise<ReadonlyMap<string, string>> {
  const named = threadsNamedIn(context);
  const found = await Promise.all(
    named.map(async ({ id, title }) => {
      const { items } = await store.hub.call<{
        readonly items: ReadonlyArray<{ readonly id: string; readonly word: string }>;
      }>("mentions.list", { q: title, kind: ">", limit: MENTION_LIMIT });
      return [id, items.find((item) => item.id === id)?.word] as const;
    }),
  );
  return new Map(found.flatMap(([id, word]) => (word ? [[id, word] as const] : [])));
}

export interface SentMessage {
  readonly id: string;
  readonly text: string;
  readonly attachments?: ReadonlyArray<ChatAttachment> | undefined;
  readonly context?: OrchestrationMessageContext | undefined;
  /** How it was said, for one sent by voice. */
  readonly voice?: unknown;
}

/** A message's text as the hub reads it. */
export async function hubText(store: HubStore, message: Pick<SentMessage, "text" | "context">) {
  const words = await threadWords(store, message.context);
  return outgoingMessage(message, (id) => words.get(id));
}

export async function sendMessage(
  store: HubStore,
  thread: string,
  message: SentMessage,
): Promise<void> {
  const { text, replyTo } = await hubText(store, message);
  const files = message.attachments ?? [];
  const room = roomOfThread(thread);
  if (room !== null) {
    if (files.length > 0) throw new UnsupportedCommandError("A room takes words, not files.");
    const post = store.swarm(room) ? postToSwarm : postToRoom;
    await post(store.hub, room, text, message.id);
    return;
  }
  const lines = await attachmentLines(store.hub, thread, files);
  // The hub is given the whole message; the composer has only the start of it.
  const answered = replyTo && store.openThread(thread)?.entry(replyTo.id)?.text;
  await store.hub.call<{ readonly entry: HubEntry }>("message.send", {
    thread,
    text: [text, lines].filter(Boolean).join("\n\n"),
    clientId: message.id,
    ...(message.voice ? { voice: message.voice } : {}),
    ...(replyTo && { replyTo: { id: replyTo.id, text: answered || replyTo.text } }),
  });
}

export interface NewThread {
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  readonly modelSelection: Extract<
    OrchestrationV2Command,
    { readonly type: "thread.create" }
  >["modelSelection"];
  readonly runtimeMode: string;
  readonly environment: "worktree" | "local";
}

export async function createThread(store: HubStore, input: NewThread): Promise<HubThread> {
  const { thread } = await store.hub.call<{ readonly thread: HubThread }>("thread.create", {
    newId: input.id,
    project: input.projectId,
    title: input.title,
    provider: hubProviderForInstance(input.modelSelection.instanceId),
    model: hubModel(input.modelSelection.model),
    effort: hubOption(input.modelSelection, "effort"),
    speed: hubOption(input.modelSelection, "speed"),
    runtime: input.runtimeMode,
    env: input.environment,
  });
  store.putThread(thread);
  await planNewThread(store, thread);
  return thread;
}

export async function addProject(
  store: HubStore,
  path: string,
  {
    title,
    create = false,
  }: { readonly title?: string | undefined; readonly create?: boolean } = {},
) {
  const { project } = await store.hub.call<{ readonly project: HubProject }>("project.add", {
    path,
    ...(title ? { title } : {}),
    ...(create ? { create } : {}),
  });
  store.putProject(project);
  return project;
}

export async function runCommand(store: HubStore, command: OrchestrationV2Command): Promise<void> {
  const simple = THREAD_ACTS[command.type];
  if (simple !== undefined && "threadId" in command) return act(store, command.threadId, simple);
  switch (command.type) {
    case "thread.create":
      await createThread(store, {
        id: command.threadId,
        projectId: command.projectId,
        title: command.title,
        modelSelection: command.modelSelection,
        runtimeMode: command.runtimeMode,
        environment: command.worktreePath === null ? "local" : "worktree",
      });
      if (command.initialMessage) {
        await sendMessage(store, command.threadId, {
          ...command.initialMessage,
          id: command.initialMessage.messageId,
        });
      }
      return;
    case "message.dispatch":
      return sendMessage(store, command.threadId, { ...command, id: command.messageId });
    case "thread.stop":
    case "run.interrupt":
      await store.hub.call("turn.interrupt", { thread: command.threadId });
      return;
    case "thread.snooze":
      return act(store, command.threadId, "snooze", { until: Date.parse(command.snoozedUntil) });
    case "thread.unsnooze":
      return act(store, command.threadId, "snooze", { until: 0 });
    case "thread.visit":
      // The hub takes back the thread's alert and its part of the app's badge.
      void store.hub.call("push.seen", { thread: command.threadId }).catch(() => undefined);
      return store.visit(command.threadId, Date.parse(command.visitedAt));
    case "thread.mark-unread":
      return store.visit(command.threadId, 0);
    case "thread.metadata.update":
      if (command.regenerateTitle)
        return act(store, command.threadId, "retitle", {}, TITLE_TIMEOUT_MS);
      if (command.title !== undefined) {
        // A bot's chat is named after the bot, so the bot is renamed.
        const bot = store.crew.bots.find((held) => held.thread === command.threadId);
        if (bot) {
          await store.hub.call("bot.cat", { bot: bot.id, name: command.title });
          return;
        }
        return act(store, command.threadId, "rename", { title: command.title });
      }
      break;
    case "thread.fork": {
      const reply = await store.hub.call<{ readonly thread: HubThread }>("thread.act", {
        thread: command.sourceThreadId,
        action: "fork",
        newId: command.targetThreadId,
      });
      return store.putThread(reply.thread);
    }
    case "thread.model-selection.set":
    case "provider.switch": {
      const { thread } = await store.hub.call<{ readonly thread: HubThread }>("thread.model", {
        thread: command.threadId,
        provider: hubProviderForInstance(command.modelSelection.instanceId),
        model: hubModel(command.modelSelection.model),
        effort: hubOption(command.modelSelection, "effort"),
      });
      return store.putThread(thread);
    }
    case "thread.runtime-mode.set":
      await store.hub.call("thread.pick", {
        thread: command.threadId,
        action: "runtime",
        value: command.runtimeMode,
      });
      return;
    case "thread.interaction-mode.set":
      if (command.interactionMode === "default") return;
      break;
    case "runtime-request.respond": {
      const ask = store.openThread(command.threadId)?.ask(command.requestId);
      await store.hub.call("ask.answer", {
        ask: command.requestId,
        answer:
          command.decision === undefined
            ? hubAnswer(command.answers)
            : hubDecision(ask, command.decision),
      });
      return;
    }
    default:
  }
  throw new UnsupportedCommandError(`Backplane cannot do this yet (${command.type}).`);
}
