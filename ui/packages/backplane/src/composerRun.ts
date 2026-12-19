/**
 * The composer's own commands (`/btw`, `/give`, `/secret`, `/intent`, `/settle`, `/project`).
 * The hub names them in its hello, runs them, and never takes one as a message.
 */
import type { OrchestrationMessageContext } from "@t3tools/contracts";

import { hubText } from "./commands.ts";
import type { HubStore } from "./store.ts";

export interface HubCommand {
  readonly word: string;
  readonly label: string;
  readonly desc: string;
}

/** The command a draft starts with: its word alone, or its word and a space or a new line. */
export function commandIn(
  commands: ReadonlyArray<HubCommand>,
  draft: string,
): HubCommand | undefined {
  const text = draft.trimStart();
  return commands.find(
    ({ word }) => text.startsWith(word) && /^(\s|$)/u.test(text.slice(word.length)),
  );
}

/** The ones that start a project, and so need no thread. */
export const makesProject = (word: string) => word === "/project" || word === "/new-project";

/** What a side question asks, "" for any other command. */
export const sideQuestion = (word: string, draft: string) =>
  word === "/btw" ? draft.trim().slice(word.length).trim() : "";

export type CommandResult =
  | { readonly kind: "btw"; readonly q: string; readonly a?: string }
  | { readonly kind: "give" | "intent" | "settle" | "project" }
  | { readonly kind: "secret"; readonly name: string }
  | { readonly kind: "edit"; readonly text: string }
  | { readonly kind: "clone"; readonly repo: string; readonly text: string }
  | { readonly kind: "made"; readonly thread: string; readonly note: string }
  | { readonly kind: "exists"; readonly path: string; readonly error: string };

/** `/project` with a first message makes a folder and its thread before it answers. */
const RUN_TIMEOUT_MS = 120_000;

export async function runCommand(
  store: HubStore,
  thread: string,
  message: { readonly text: string; readonly context?: OrchestrationMessageContext },
): Promise<CommandResult> {
  const { text } = await hubText(store, message);
  return store.hub.call<CommandResult>(
    "composer.run",
    { thread, text, exists: true },
    RUN_TIMEOUT_MS,
  );
}

// What a command leaves over the composer, by thread.

export interface SideAnswer {
  readonly q: string;
  /** Null while the model writes it. */
  readonly a: string | null;
}

export interface CommandCards {
  readonly answers: Readonly<Record<string, SideAnswer>>;
  /** A secret box a person opened with `/secret`, with the name they gave. */
  readonly secrets: Readonly<Record<string, string>>;
}

let cards: CommandCards = { answers: {}, secrets: {} };
const listeners = new Set<() => void>();

export const commandCards = (): CommandCards => cards;
export const watchCommandCards = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const put = (next: Partial<CommandCards>) => {
  cards = { ...cards, ...next };
  for (const listener of listeners) listener();
};

const without = <T>(held: Readonly<Record<string, T>>, thread: string) =>
  Object.fromEntries(Object.entries(held).filter(([id]) => id !== thread));

export const putAnswer = (thread: string, answer: SideAnswer) =>
  put({ answers: { ...cards.answers, [thread]: answer } });
export const closeAnswer = (thread: string) => put({ answers: without(cards.answers, thread) });
export const openSecret = (thread: string, name: string) =>
  put({ secrets: { ...cards.secrets, [thread]: name } });
export const closeSecret = (thread: string) => put({ secrets: without(cards.secrets, thread) });

/** The hub answers a side question later, to the connection that asked. */
export function takeAnswer(push: Readonly<Record<string, unknown>>): void {
  const { thread, q, a } = push;
  if (typeof thread !== "string" || typeof q !== "string" || typeof a !== "string") return;
  // Closed, or asked anew, before its answer came.
  if (cards.answers[thread]?.q !== q) return;
  putAnswer(thread, { q, a });
}
