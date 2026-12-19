/** What the hub says about a thread beside its messages, and the buttons it names for each. */
import type { OrchestrationV2ThreadShell, ThreadId } from "@t3tools/contracts";

import { roomOfThread } from "./crew.ts";
import type { HubConnection, HubEntry } from "./hub.ts";

/** A turn writes many entries; a panel is read once after a burst of them. */
const SETTLE_MS = 350;

/** A room has no panels, and a thread the hub does not have yet has none either. */
export const hasPanels = (thread: string | null): thread is string =>
  thread !== null && roomOfThread(thread) === null;

/** Reads a panel now and whenever the hub says its thread moved. Returns how to stop. */
export function watchThreadPanel<T>(
  hub: HubConnection,
  method: string,
  thread: string,
  extra: Readonly<Record<string, unknown>> | undefined,
  show: (value: T) => void,
): () => void {
  let current = true;
  let due: ReturnType<typeof setTimeout> | undefined;
  const read = () =>
    void hub.call<T>(method, { thread, ...extra }).then(
      (value) => {
        if (current) show(value);
      },
      () => undefined,
    );
  read();
  const stop = hub.onPush((push) => {
    if ((push as { readonly thread?: unknown }).thread !== thread) return;
    clearTimeout(due);
    due = setTimeout(read, SETTLE_MS);
  });
  return () => {
    current = false;
    clearTimeout(due);
    stop();
  };
}

/** `thread.queue` */
export interface QueueButton {
  readonly label: string;
  readonly action: string;
  readonly value: string;
}

export interface QueueRow {
  readonly msg: string;
  readonly tag: string;
  readonly text: string;
  readonly buttons: ReadonlyArray<QueueButton>;
}

export interface ThreadQueue {
  readonly rows: ReadonlyArray<QueueRow>;
  readonly more: string;
}

const EDITS = new Set(["q-edit", "o-edit"]);

/** The first row's way into the conversation, and the last row's way back to the draft. */
export const sendsNow = (row: QueueRow | undefined) =>
  row?.buttons.find((button) => button.action === "q-steer");
export const editsRow = (row: QueueRow | undefined) =>
  row?.buttons.find((button) => EDITS.has(button.action));

/** Presses a row's button; answers the words that went back to the draft, if it took them back. */
export async function pressQueue(
  hub: HubConnection,
  thread: string,
  button: QueueButton,
): Promise<string> {
  const { text } = await hub.call<{ readonly text?: string }>("queue.act", {
    thread,
    action: button.action,
    value: button.value,
  });
  return (EDITS.has(button.action) && text) || "";
}

/** `thread.entries` while a spending or usage limit holds the thread. */
export interface PauseButton {
  readonly label: string;
  readonly action: string;
  readonly value?: string;
  readonly primary?: boolean;
}

export interface Pause {
  readonly head: string;
  readonly text: string;
  readonly buttons: ReadonlyArray<PauseButton>;
}

export type PauseArea = "budget" | "quota";
export type ThreadPauses = { readonly [Area in PauseArea]?: Pause };
export const PAUSE_AREAS: ReadonlyArray<PauseArea> = ["budget", "quota"];
/** The pauses come with a thread's entries, of which one is enough. */
export const ONE_ENTRY = { limit: 1 };

/** The hub's buttons name their area (`budget-raise`); its calls take the action alone. */
export const actionOf = (button: PauseButton): string =>
  button.action.replace(/^(?:budget|quota)-/u, "");

export const pressPause = (
  hub: HubConnection,
  thread: string,
  area: PauseArea,
  button: PauseButton,
) => hub.call(`thread.${area}`, { thread, action: actionOf(button), value: button.value ?? "" });

/** `thread.review` */
export interface ThreadReview {
  readonly review: {
    readonly on: boolean;
    readonly text: string;
    readonly button: string;
    readonly tip: string;
    readonly value: string | boolean;
  } | null;
}

/** `thread.work` */
export interface WorkRow {
  readonly title: string;
  readonly kind: string;
  readonly state: string;
  readonly doing?: string;
  readonly act?: string;
  readonly value?: string;
  readonly label?: string;
  readonly key?: string;
  readonly meta?: string;
  readonly took?: string;
  readonly last?: string;
  readonly detail?: unknown;
}

export interface ThreadWork {
  readonly subs: { readonly rows: ReadonlyArray<WorkRow> } | null;
}

export const isWorking = (row: WorkRow) => row.state === "working" || row.state === "waiting";
export const workNote = (row: WorkRow) =>
  [row.doing || row.last, row.took].filter(Boolean).join(" · ") || row.meta || row.state;

/** `thread.sub`: one subagent's own timeline. */
export interface SubagentView {
  readonly title: string;
  readonly state: string;
  readonly live: boolean;
  readonly meta: string;
  readonly took: string;
  readonly act: string | null;
  readonly value: string | null;
  readonly label: string | null;
  readonly more: number;
  readonly entries: ReadonlyArray<HubEntry>;
}

/** Follows a subagent; null once the hub no longer keeps its steps. Returns how to stop. */
export function watchSubagent(
  hub: HubConnection,
  thread: string,
  key: string,
  show: (view: SubagentView | null) => void,
): () => void {
  let subscription: string | undefined;
  let current = true;
  const take = (view: SubagentView | null) => {
    if (current) show(view);
  };
  const stop = hub.onPush((push) => {
    const sent = push as unknown as Record<string, unknown>;
    if (sent.k === "sub" && sent.thread === thread && sent.key === key) {
      take(sent.view as SubagentView | null);
    }
  });
  const drop = (sub: string) => void hub.call("unsubscribe", { sub }).catch(() => undefined);
  hub.call<{ readonly sub: string }>("subscribe", { topic: "sub", thread, key }).then(
    ({ sub }) => {
      if (current) subscription = sub;
      else drop(sub);
    },
    () => undefined,
  );
  hub.call<{ readonly view: SubagentView | null }>("thread.sub", { thread, key }).then(
    ({ view }) => take(view),
    () => take(null),
  );
  return () => {
    current = false;
    stop();
    if (subscription) drop(subscription);
  };
}

/** `thread.usage` */
export interface ThreadUsage {
  readonly usage: {
    readonly ctx?: {
      /** Null when the agent does not say how much it can hold: `big` is then the tokens held. */
      readonly pct: number | null;
      readonly big: string;
      readonly line: string;
      readonly tone: string;
    } | null;
    /** Sent only where a task budget is set, here or for every thread. */
    readonly budget?: {
      readonly limit: string;
      readonly spent: string;
      readonly frac: number;
      readonly reached: boolean;
      readonly buttons: ReadonlyArray<PauseButton>;
    } | null;
  } | null;
  readonly combo: {
    readonly account?: string;
    readonly windows?: ReadonlyArray<{
      readonly label: string;
      readonly left: number;
      readonly tone: string;
      readonly applies: boolean;
      readonly resets: string;
    }>;
    readonly extra?: string;
  } | null;
}

type ContextUse = NonNullable<NonNullable<ThreadUsage["usage"]>["ctx"]>;

/** "15 of 200k", or "15 tokens held" where the size is not known. */
export const contextLine = (context: ContextUse) =>
  context.pct === null ? `${context.big} ${context.line}` : context.line;

/** `thread.buy` */
export interface BuyOffer {
  readonly buy: { readonly label: string; readonly tip: string } | null;
}

/** The hub prices the files and opens a thread of its own for the order. */
const BUY_TIMEOUT_MS = 120_000;

export const startOrder = async (hub: HubConnection, thread: string): Promise<string> =>
  (await hub.call<{ readonly thread: string }>("order.buy", { thread }, BUY_TIMEOUT_MS)).thread;

/** `thread.order` */
export interface ThreadOrder {
  readonly order: {
    readonly name: string;
    readonly steps: ReadonlyArray<{ readonly label: string; readonly mark: "done" | "on" | "" }>;
    readonly line?: string;
    readonly waiting?: string;
    readonly total?: string;
    readonly customs?: string;
    readonly pay?: string;
    readonly label?: string;
  } | null;
}

/** `thread.context`: what an agent was told when it started. */
export interface ContextInstruction {
  readonly path: string;
  readonly bytes: number;
  readonly estimated_tokens: number;
  readonly status: string;
  readonly preview: string;
  readonly note: string;
}

export interface ContextSkill {
  readonly scope: string;
  readonly status: string;
  readonly name: string;
  readonly description: string;
  readonly path: string;
  readonly source: string;
}

export interface ContextServerFile {
  readonly path: string;
  readonly sha256: string;
  readonly state: string;
  readonly error: string;
  readonly servers: ReadonlyArray<{
    readonly name: string;
    readonly command: string;
    readonly args: ReadonlyArray<string>;
    readonly url: string;
    readonly status: string;
  }>;
}

export interface AgentContext {
  readonly cwd: string;
  readonly instructions: ReadonlyArray<ContextInstruction>;
  readonly skills: ReadonlyArray<ContextSkill>;
  readonly mcp: ReadonlyArray<ContextServerFile>;
  readonly prompt: string;
  readonly sections: {
    readonly base: string;
    readonly instructions: string;
    readonly skills: string;
  };
}

/** `secret.asks` */
export interface SecretAsks {
  readonly asks: ReadonlyArray<{ readonly name: string; readonly purpose: string }>;
}

export const RESTORE_TIMEOUT_MS = 120_000;

/** A thread's parent and its own forks and helpers, newest first. Cousins are left out. */
export function relatedThreads<
  Thread extends Pick<OrchestrationV2ThreadShell, "id" | "lineage" | "updatedAt">,
>(
  id: ThreadId,
  family: ReadonlyArray<Thread>,
): { readonly parent: Thread | null; readonly children: ReadonlyArray<Thread> } {
  const parentId = family.find((thread) => thread.id === id)?.lineage.parentThreadId ?? null;
  return {
    parent: (parentId && family.find((thread) => thread.id === parentId)) || null,
    children: family
      .filter((thread) => thread.lineage.parentThreadId === id)
      .toSorted((left, right) => Number(right.updatedAt) - Number(left.updatedAt)),
  };
}
