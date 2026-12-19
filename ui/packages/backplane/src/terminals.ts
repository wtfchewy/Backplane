/**
 * Terminals. The UI names a terminal itself ("term-1" of a thread) and the hub hands out its own
 * key, so the pairing is kept here and in this browser, for a reload to find its shells again.
 */
import type {
  TerminalAttachStreamEvent,
  TerminalMetadataStreamEvent,
  TerminalSessionSnapshot,
  TerminalSummary,
} from "@t3tools/contracts";

import type { HubPush } from "./hub.ts";
import { readTerminalKeys, writeTerminalKeys } from "./storage.ts";
import type { HubStore } from "./store.ts";
import { projectHomeThread } from "./views.ts";
import { threadOfFolder } from "./workspace.ts";

interface TermReply {
  readonly key: string;
  readonly g: number;
  readonly o: number;
  readonly state: string;
  readonly cols: number;
  readonly rows: number;
  readonly title: string;
  readonly b: string;
}

interface TermRow extends TermReply {
  readonly thread: string;
  readonly cwd: string;
  readonly at: number;
}

export interface TerminalName {
  readonly threadId: string;
  readonly terminalId: string;
}

interface Terminal extends TerminalName {
  key: string;
  cwd: string;
  /** As the view asked for it: the view starts over when the list answers with another. */
  worktreePath: string | null;
  state: string;
  title: string;
}

const nameOf = (name: TerminalName) => `${name.threadId}\n${name.terminalId}`;

const isOver = (state: string) =>
  state === "stopped" || state === "failed to start" || state.startsWith("exited");
const exitCodeOf = (state: string) =>
  state.startsWith("exited ") ? Number.parseInt(state.slice(7), 10) || 0 : null;
const statusOf = (state: string) =>
  state === "failed to start" ? "error" : isOver(state) ? "exited" : "running";

export type CommandEnd = "running" | "finished" | "failed" | "stopped";

/** How the command an agent ran in a terminal stands; the shell may outlive it ("done 0"). */
export function commandEnd(state: string): CommandEnd | undefined {
  const ended = /^(?:done|exited) ?(-?\d*)$/.exec(state);
  if (ended) return Number(ended[1] || 0) === 0 ? "finished" : "failed";
  if (state === "failed to start") return "failed";
  return state === "running" || state === "stopped" ? state : undefined;
}

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

export function base64Of(data: string, binary: boolean): string {
  if (binary) return btoa(data);
  let bytes = "";
  for (const byte of new TextEncoder().encode(data)) bytes += String.fromCharCode(byte);
  return btoa(bytes);
}

/**
 * The part of `bytes` past `held`, when they start at `offset` of the output. Null means bytes
 * were missed and the screen has to be read again.
 */
export function newBytes(held: number, offset: number, bytes: Uint8Array): Uint8Array | null {
  if (offset > held) return null;
  return bytes.subarray(Math.min(held - offset, bytes.length));
}

/** One for each paired hub on a phone; the browser has only its page's own. */
const live = new Set<HubTerminals>();

/** Gives a shell the hub already has, such as one an agent opened, a name here. */
export function adoptTerminal(name: TerminalName, key: string, environmentId?: string): void {
  const terminals = [...live].findLast(
    (held) => environmentId === undefined || held.environmentId === environmentId,
  );
  terminals?.adopt(name, key);
}

export class HubTerminals {
  readonly #store: HubStore;
  readonly #keys = readTerminalKeys();
  readonly #terminals = new Map<string, Terminal>();
  readonly #watchers = new Map<string, number>();
  readonly #metadata = new Set<(event: TerminalMetadataStreamEvent) => void>();
  readonly #opening = new Map<string, Promise<TermReply>>();
  readonly #closed = new Set<(key: string) => void>();

  get environmentId(): string {
    return this.#store.environmentId;
  }

  constructor(store: HubStore) {
    this.#store = store;
    live.add(this);
    store.hub.onClose(() => live.delete(this));
    store.hub.onPush((push) => {
      if (push.k !== "term" || typeof push.state !== "string") return;
      for (const terminal of this.#terminals.values()) {
        if (terminal.key !== push.key) continue;
        terminal.state = push.state;
        this.#publish(terminal);
      }
    });
  }

  /** The hub's shell for this name, started when there is none, or when the last one ended. */
  #reply(name: TerminalName, input: OpenInput): Promise<TermReply> {
    const id = nameOf(name);
    const running = this.#opening.get(id);
    if (running) return running;
    const opened = this.#openShell(name, input).finally(() => this.#opening.delete(id));
    this.#opening.set(id, opened);
    return opened;
  }

  async #openShell(name: TerminalName, input: OpenInput): Promise<TermReply> {
    const known = this.#keys.get(nameOf(name));
    if (known !== undefined) {
      const reply = await this.#store.hub
        .call<TermReply>("term.read", { key: known })
        .catch(() => null);
      if (reply && !(input.restart && isOver(reply.state))) return this.#hold(name, reply, input);
    }
    const reply = await this.#store.hub.call<TermReply>("term.new", {
      ...this.#placeOf(name, input.cwd ?? ""),
      cols: input.cols ?? 80,
      rows: input.rows ?? 24,
    });
    this.#keys.set(nameOf(name), reply.key);
    writeTerminalKeys(this.#keys);
    return this.#hold(name, reply, input);
  }

  /** A draft has no thread on the hub yet, so its shell opens in the project. */
  #placeOf(name: TerminalName, cwd: string): { thread: string } | { project: string } {
    if (this.#store.threads.has(name.threadId)) return { thread: name.threadId };
    const thread = threadOfFolder(this.#store, cwd);
    const project = [...this.#store.projects.keys()].find((id) => projectHomeThread(id) === thread);
    return project === undefined ? { thread } : { project };
  }

  #hold(name: TerminalName, reply: TermReply, input: OpenInput): TermReply {
    const held = this.#terminals.get(nameOf(name));
    const terminal: Terminal = {
      threadId: name.threadId,
      terminalId: name.terminalId,
      key: reply.key,
      cwd: input.cwd || held?.cwd || "/",
      worktreePath:
        input.worktreePath === undefined ? (held?.worktreePath ?? null) : input.worktreePath,
      state: reply.state,
      title: reply.title,
    };
    this.#terminals.set(nameOf(name), terminal);
    this.#publish(terminal);
    return reply;
  }

  adopt(name: TerminalName, key: string): void {
    this.#keys.set(nameOf(name), key);
    writeTerminalKeys(this.#keys);
  }

  async open(name: TerminalName, input: OpenInput): Promise<TerminalSessionSnapshot> {
    return this.#snapshot(name, await this.#reply(name, { ...input, restart: true }));
  }

  #snapshot(name: TerminalName, reply: TermReply): TerminalSessionSnapshot {
    return {
      ...this.#summaryFields(this.#terminals.get(nameOf(name))!),
      history: new TextDecoder().decode(bytesOf(reply.b)),
      sequence: reply.o,
      sessionGeneration: String(reply.g),
      cols: reply.cols,
      rows: reply.rows,
    };
  }

  #summaryFields(terminal: Terminal) {
    return {
      threadId: terminal.threadId,
      terminalId: terminal.terminalId,
      cwd: terminal.cwd,
      worktreePath: terminal.worktreePath,
      status: statusOf(terminal.state),
      pid: null,
      exitCode: exitCodeOf(terminal.state),
      exitSignal: null,
      label: terminal.title.slice(0, 128),
      updatedAt: new Date().toISOString(),
    } as const;
  }

  /** The screen now, then what the shell prints, until the answer is called. */
  async attach(
    name: TerminalName,
    input: OpenInput,
    emit: (event: TerminalAttachStreamEvent) => void,
  ): Promise<() => void> {
    const { key } = await this.#reply(name, input);
    const { hub } = this.#store;
    let generation = 0;
    let held = 0;
    let decoder = new TextDecoder();
    let ready = false;
    let stopped = false;
    const early: Array<HubPush> = [];

    const show = (reply: TermReply) => {
      generation = reply.g;
      held = reply.o;
      decoder = new TextDecoder();
      emit({ type: "snapshot", snapshot: this.#snapshot(name, reply) });
    };
    const readAgain = async () => {
      ready = false;
      const reply = await hub.call<TermReply>("term.read", { key });
      if (stopped) return;
      show(reply);
      ready = true;
      for (const push of early.splice(0)) take(push);
    };
    const take = (push: HubPush) => {
      const state = typeof push.state === "string" ? push.state : "";
      const bytes = bytesOf(typeof push.b === "string" ? push.b : "");
      const offset = push.o as number | undefined;
      if (Array.isArray(push.reset)) {
        const [cols = 80, rows = 24] = push.reset as ReadonlyArray<number>;
        const terminal = this.#terminals.get(nameOf(name))!;
        show({
          key,
          cols,
          rows,
          g: (push.g as number | undefined) ?? generation,
          o: offset ?? held,
          b: push.b as string,
          state: terminal.state,
          title: terminal.title,
        });
      } else if (bytes.length > 0) {
        const fresh =
          push.g === generation && offset !== undefined ? newBytes(held, offset, bytes) : null;
        if (fresh === null) return void readAgain().catch(() => undefined);
        held += fresh.length;
        const data = decoder.decode(fresh, { stream: true });
        if (data) emit({ ...name, type: "output", data, sequence: held });
      }
      if (state === "failed to start") {
        emit({ ...name, type: "error", message: "The shell could not start." });
      } else if (isOver(state)) {
        emit({ ...name, type: "exited", exitCode: exitCodeOf(state), exitSignal: null });
      }
    };

    const offPush = hub.onPush((push) => {
      if (push.k !== "term" || push.key !== key) return;
      if (ready) take(push);
      else early.push(push);
    });
    const onClosed = (closed: string) => {
      if (closed === key) emit({ ...name, type: "closed" });
    };
    this.#closed.add(onClosed);
    this.#watchers.set(key, (this.#watchers.get(key) ?? 0) + 1);
    const stop = () => {
      if (stopped) return;
      stopped = true;
      offPush();
      this.#closed.delete(onClosed);
      const left = (this.#watchers.get(key) ?? 1) - 1;
      this.#watchers.set(key, left);
      if (left === 0) void hub.call("term.unwatch", { key }).catch(() => undefined);
    };
    try {
      show(await hub.call<TermReply>("term.watch", { key }));
    } catch (error) {
      stop();
      throw error;
    }
    ready = true;
    for (const push of early.splice(0)) take(push);
    return stop;
  }

  #key(name: TerminalName): string {
    const key = this.#terminals.get(nameOf(name))?.key;
    if (key === undefined) throw new Error("This terminal is not open.");
    return key;
  }

  async write(name: TerminalName, data: string, binary: boolean): Promise<void> {
    if (data === "") return;
    await this.#store.hub.call("term.write", {
      key: this.#key(name),
      b: base64Of(data, binary),
    });
  }

  async resize(name: TerminalName, cols: number, rows: number): Promise<void> {
    await this.#store.hub.call("term.resize", { key: this.#key(name), cols, rows });
  }

  /** Stops one terminal, or every one of the thread's. */
  async close(threadId: string, terminalId: string | undefined): Promise<void> {
    const closing = [...this.#terminals.values()].filter(
      (terminal) =>
        terminal.threadId === threadId &&
        (terminalId === undefined || terminal.terminalId === terminalId),
    );
    for (const terminal of closing) {
      this.#terminals.delete(nameOf(terminal));
      this.#keys.delete(nameOf(terminal));
      writeTerminalKeys(this.#keys);
      await this.#store.hub.call("term.stop", { key: terminal.key }).catch(() => undefined);
      for (const listener of this.#closed) listener(terminal.key);
      for (const emit of this.#metadata) {
        emit({ type: "remove", threadId: terminal.threadId, terminalId: terminal.terminalId });
      }
    }
  }

  // The list

  async watchMetadata(emit: (event: TerminalMetadataStreamEvent) => void): Promise<() => void> {
    const { terms } = await this.#store.hub.call<{ readonly terms: ReadonlyArray<TermRow> }>(
      "term.list",
    );
    const rows = new Map(terms.map((row) => [row.key, row]));
    for (const [id, key] of this.#keys) {
      const row = rows.get(key);
      const [threadId, terminalId] = id.split("\n");
      if (!row || !threadId || !terminalId || this.#terminals.has(id)) continue;
      this.#terminals.set(id, {
        threadId,
        terminalId,
        key,
        cwd: row.cwd || "/",
        worktreePath: null,
        state: row.state,
        title: row.title,
      });
    }
    this.#metadata.add(emit);
    emit({
      type: "snapshot",
      terminals: [...this.#terminals.values()].map((terminal) => this.#summary(terminal)),
    });
    return () => this.#metadata.delete(emit);
  }

  #summary(terminal: Terminal): TerminalSummary {
    return { ...this.#summaryFields(terminal), hasRunningSubprocess: false };
  }

  #publish(terminal: Terminal): void {
    for (const emit of this.#metadata) emit({ type: "upsert", terminal: this.#summary(terminal) });
  }
}

export interface OpenInput {
  readonly cwd?: string | undefined;
  readonly worktreePath?: string | null | undefined;
  readonly cols?: number | undefined;
  readonly rows?: number | undefined;
  /** Start a new shell when the last one has ended. */
  readonly restart?: boolean | undefined;
}
