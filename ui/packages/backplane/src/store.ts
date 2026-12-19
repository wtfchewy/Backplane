/**
 * What one hub connection knows: the sidebar's rows, the agents, and each thread a page has
 * open. It turns the hub's pushes into the items the UI's two live streams carry.
 */
import {
  EnvironmentId,
  EventId,
  ProjectId,
  ThreadId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ShellSnapshot,
  type OrchestrationV2ShellStreamItem,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2ThreadStreamItem,
  type ServerProvider,
} from "@t3tools/contracts";

import {
  CHATS_PROJECT,
  CHATS_PROJECT_ID,
  CREW_PROJECT,
  NO_CREW,
  projectOfThread,
  quietBotRow,
  publishCrew,
  roomEntries,
  roomOfThread,
  roomRow,
  roomThreadId,
  type Crew,
  type HubPost,
} from "./crew.ts";
import { unreadNews } from "./entries.ts";
import { swarmEntries, swarmRow, type HubSwarm, type SwarmBoard } from "./swarm.ts";
import type {
  HubAgent,
  HubAsk,
  HubConnection,
  HubEntry,
  HubProject,
  HubPush,
  HubThread,
} from "./hub.ts";
import {
  eventsBetween,
  projectionOf,
  projectShellOf,
  draftWordsOf,
  providerOf,
  threadShellOf,
} from "./map.ts";
import { readVisits, writeVisit } from "./storage.ts";

const PAGE_SIZE = 32;
/** How much history opens with a thread; a longer one is loaded up to here. */
const MAX_HISTORY = 2_000;
/** The most posts the hub answers of a room. */
const ROOM_POSTS = 200;

interface ThreadOpenReply {
  readonly sub: number | string;
  readonly thread?: HubThread;
  readonly entries: ReadonlyArray<HubEntry>;
  readonly next?: string | null;
}

interface EntriesReply {
  readonly entries: ReadonlyArray<HubEntry>;
  readonly next: string | null;
}

type Listener<T> = (item: T) => void;

class OpenThread {
  readonly listeners = new Set<Listener<OrchestrationV2ThreadStreamItem>>();
  readonly ready: Promise<void>;
  readonly #store: HubStore;
  readonly #id: string;
  #sub: number | string | undefined;
  #row: HubThread | undefined;
  #entries: Array<HubEntry> = [];
  /** Entries added in front of the first page, which keep their place in the count. */
  #older = 0;
  #dirty = false;
  #closed = false;
  projection: OrchestrationV2ThreadProjection | undefined;

  constructor(store: HubStore, id: string) {
    this.#store = store;
    this.#id = id;
    this.ready = this.#open();
    this.ready.catch(() => undefined);
  }

  #project(row: HubThread): OrchestrationV2ThreadProjection {
    // Everyone can write in a room while its members work, so it has no turn of its own.
    const shown =
      roomOfThread(this.#id) === null
        ? row
        : { ...row, state: "idle" as const, status: "inactive", waiting: 0 };
    return projectionOf(shown, this.#entries, {
      firstIndex: this.#older,
      environmentId: this.#store.environmentId,
    });
  }

  async #open(): Promise<void> {
    const room = roomOfThread(this.#id);
    if (room !== null) {
      this.#row = this.#store.threads.get(this.#id);
      if (!this.#row) throw new Error("This room is not on the hub.");
      this.#entries = await this.#posts(room);
      this.projection = this.#project(this.#row);
      return;
    }
    const reply = await this.#store.hub.call<ThreadOpenReply>("thread.open", {
      thread: this.#id,
      limit: PAGE_SIZE,
    });
    this.#sub = reply.sub;
    if (this.#closed) return this.close();
    const row = reply.thread ?? this.#store.threads.get(this.#id);
    if (!row) throw new Error("This thread is not on the hub.");
    this.#row = this.#store.placed(row);
    // Pushes may have arrived with the reply; what they carry is newer than its page.
    const pushed = this.#entries;
    this.#entries = [...reply.entries];
    for (const entry of pushed) this.#put(entry);
    this.projection = this.#project(this.#row);
    if (reply.next) void this.#loadOlder(reply.next).catch(() => undefined);
  }

  async #posts(room: string): Promise<Array<HubEntry>> {
    if (this.#store.swarm(room)) {
      const board = await this.#store.hub.call<SwarmBoard>("swarm.get", {
        room,
        limit: ROOM_POSTS,
      });
      return [...swarmEntries(board.posts)];
    }
    const { posts } = await this.#store.hub.call<{ readonly posts: ReadonlyArray<HubPost> }>(
      "room.posts",
      { room, limit: ROOM_POSTS },
    );
    return [...roomEntries(posts)];
  }

  /** A room has no pushes of its own posts, only word that there are some. */
  async readRoom(room: string): Promise<void> {
    const entries = await this.#posts(room);
    if (this.#closed) return;
    this.#entries = entries;
    this.#schedule();
  }

  async #loadOlder(first: string): Promise<void> {
    let before: string | null = first;
    let older: ReadonlyArray<HubEntry> = [];
    while (before !== null && older.length < MAX_HISTORY && !this.#closed) {
      const page: EntriesReply = await this.#store.hub.call("thread.entries", {
        thread: this.#id,
        limit: PAGE_SIZE,
        before,
      });
      older = [...page.entries, ...older];
      before = page.next;
    }
    if (this.#closed || older.length === 0) return;
    this.#entries = [...older, ...this.#entries];
    this.#older += older.length;
    this.#publishSnapshot();
  }

  /** It was deleted, here or on another screen: its page has nothing left to show. */
  end(): void {
    if (this.#closed || !this.projection) return;
    const sequence = this.#store.sequence();
    const event: OrchestrationV2DomainEvent = {
      type: "thread.deleted",
      payload: this.projection.thread,
      id: EventId.make(`hub:${sequence}`),
      threadId: this.projection.thread.id,
      occurredAt: this.projection.updatedAt,
    };
    this.#emit({ kind: "event", sequence, event });
  }

  /** The word came on its own subscription: one only gone from the lists can be a far machine away. */
  isFollowedBy(push: HubPush): boolean {
    return this.#sub !== undefined && push.sub === this.#sub;
  }

  setRow(row: HubThread): void {
    this.#row = row;
    this.#schedule();
  }

  receive(push: HubPush): void {
    if (push.k === "entry.removed") return this.#drop(push.id as string);
    if (push.k === "news.read") return this.#readNews(push);
    if (push.k !== "entry") return;
    this.#put(push.entry as HubEntry);
    this.#schedule();
  }

  ask(id: string): HubAsk | undefined {
    return this.#entries.findLast((entry) => entry.ask?.id === id)?.ask;
  }

  /** A card marked read here or on another screen: one by its id, or all of them up to a time. */
  #readNews(push: HubPush): void {
    const until = typeof push.until === "number" ? push.until : 0;
    this.#entries = this.#entries.map((entry) =>
      entry.push && (entry.id === push.id || entry.at <= until)
        ? { ...entry, push: { ...entry.push, acked: push.acked === true } }
        : entry,
    );
  }

  unreadNews(): number {
    return unreadNews(this.#entries);
  }

  entry(id: string): HubEntry | undefined {
    return this.#entries.find((entry) => entry.id === id);
  }

  /** The ask that carries a proposed plan still waiting for an answer. */
  openPlan(): string | undefined {
    return this.#entries.findLast(({ ask }) => ask?.kind === "plan" && ask.state === "open")?.ask
      ?.id;
  }

  snapshot(): OrchestrationV2ThreadStreamItem {
    return {
      kind: "snapshot",
      snapshotSequence: this.#store.sequence(),
      projection: this.projection!,
    };
  }

  close(): void {
    this.#closed = true;
    if (this.#sub !== undefined) {
      void this.#store.hub.call("unsubscribe", { sub: this.#sub }).catch(() => undefined);
    }
  }

  #drop(id: string): void {
    this.#entries = this.#entries.filter((entry) => entry.id !== id);
    this.#schedule();
  }

  #put(entry: HubEntry): void {
    const index = this.#entries.findLastIndex((held) => held.id === entry.id);
    if (index === -1) this.#entries.push(entry);
    else this.#entries[index] = entry;
  }

  /** One turn's pushes come in bursts (entry, turn, thread); they are read as one change. */
  #schedule(): void {
    if (this.#dirty) return;
    this.#dirty = true;
    queueMicrotask(() => {
      this.#dirty = false;
      if (this.#closed || !this.#row || !this.projection) return;
      const next = this.#project(this.#row);
      const events = eventsBetween(this.projection, next, () => `hub:${this.#store.sequence()}`);
      if (events === null) return this.#publishSnapshot();
      this.projection = next;
      for (const event of events) {
        this.#emit({ kind: "event", sequence: this.#store.sequence(), event });
      }
    });
  }

  #publishSnapshot(): void {
    this.projection = this.#project(this.#row!);
    this.#emit(this.snapshot());
  }

  #emit(item: OrchestrationV2ThreadStreamItem): void {
    for (const listener of this.listeners) listener(item);
  }
}

const SKILL_LIMIT = 200;

export class HubStore {
  readonly hub: HubConnection;
  readonly projects = new Map<string, HubProject>();
  readonly threads = new Map<string, HubThread>();
  readonly ready: Promise<void>;
  providers: ReadonlyArray<ServerProvider> = [];
  crew: Crew = NO_CREW;
  /** Set from the hub's hello, before anything is served. */
  environmentId = EnvironmentId.make("backplane");
  readonly #shellListeners = new Set<Listener<OrchestrationV2ShellStreamItem>>();
  readonly #open = new Map<string, OpenThread>();
  readonly #visits = readVisits();
  // Later than any sequence an earlier page could have cached.
  #sequence = Date.now();

  constructor(hub: HubConnection) {
    this.hub = hub;
    hub.onPush((push) => this.#receive(push));
    this.ready = this.#load();
    this.ready.catch(() => undefined);
  }

  sequence(): number {
    return ++this.#sequence;
  }

  async #load(): Promise<void> {
    const [shell, archived, oldChats] = await Promise.all([
      this.hub.call<{
        readonly projects?: ReadonlyArray<HubProject>;
        readonly threads?: ReadonlyArray<HubThread>;
      }>("shell.sync"),
      this.hub.call<{ readonly threads: ReadonlyArray<HubThread> }>("threads.list", {
        archived: true,
        limit: 200,
      }),
      this.#oldChats(),
      this.loadProviders(),
      this.#readSwarms(),
    ]);
    for (const project of [CREW_PROJECT, ...(shell.projects ?? [])]) {
      this.projects.set(project.id, project);
    }
    for (const thread of [...oldChats, ...archived.threads, ...(shell.threads ?? [])]) {
      this.threads.set(thread.id, this.placed(thread));
    }
    await this.#loadCrew();
  }

  /** Chats with no project from an older version, which no other list names. */
  async #oldChats(): Promise<ReadonlyArray<HubThread>> {
    if (!this.hub.has("history")) return [];
    const { live, threads } = await this.hub.call<{
      readonly live: ReadonlyArray<HubThread>;
      readonly threads: ReadonlyArray<HubThread>;
    }>("history.list", { limit: 200 });
    return [...live, ...threads];
  }

  async loadProviders(): Promise<void> {
    const [{ picker }, { items }] = await Promise.all([
      this.hub.call<{
        readonly picker: { readonly agents: Readonly<Record<string, HubAgent>> };
      }>("thread.picker"),
      this.hub.call<{
        readonly items: ReadonlyArray<{ readonly word: string; readonly detail: string }>;
      }>("mentions.list", { kind: "$", limit: SKILL_LIMIT }),
    ]);
    const words = draftWordsOf(
      // Secrets are set on the machine itself, never from a paired browser.
      this.hub.commands.filter(({ word }) => word !== "/secret" || !this.hub.pairedBrowser),
      items,
    );
    const checkedAt = Date.now();
    this.providers = Object.entries(picker.agents).map(([name, agent]) =>
      providerOf(name, agent, checkedAt, words),
    );
  }

  // The crew

  async #loadCrew(): Promise<void> {
    const listed = await this.hub.call<Omit<Crew, "swarms">>("bots.list");
    const crew = { ...listed, swarms: this.crew.swarms };
    this.crew = crew;
    const rows = await Promise.all(
      crew.rooms.map(async (room) => {
        const held = this.threads.get(roomThreadId(room.id));
        if (held) return { ...held, title: room.name };
        return roomRow(room, await this.#lastPost(room.id), false);
      }),
    );
    for (const row of rows) this.putThread(row);
    for (const swarm of crew.swarms) this.#putSwarm(swarm.id);
    for (const id of this.threads.keys()) {
      const room = roomOfThread(id);
      if (room === null || this.swarm(room)) continue;
      if (crew.rooms.some((held) => held.id === room)) continue;
      this.#open.get(id)?.end();
      this.removeThread(id);
    }
    // A thread made for a new bot was listed before the bot was.
    const chats = await this.#botChats(crew);
    for (const bot of crew.bots) {
      const thread = this.threads.get(bot.thread) ?? chats.get(bot.thread);
      if (!thread) this.putThread(quietBotRow(bot));
      else if (!this.threads.has(bot.thread) || thread.project === CHATS_PROJECT_ID) {
        this.putThread({ ...thread, project: "" });
      }
    }
    publishCrew(this.environmentId, crew);
  }

  /** The bots' chats not held yet: the sidebar's one reply (`shell.sync`) leaves them out. */
  async #botChats(crew: Crew): Promise<ReadonlyMap<string, HubThread>> {
    if (crew.bots.every((bot) => this.threads.has(bot.thread))) return new Map();
    const { threads } = await this.hub.call<{ readonly threads: ReadonlyArray<HubThread> }>(
      "threads.list",
      { limit: 200 },
    );
    return new Map(threads.map((thread) => [thread.id, thread]));
  }

  swarm(room: string): HubSwarm | undefined {
    return this.crew.swarms.find((swarm) => swarm.id === room);
  }

  async #readSwarms(): Promise<void> {
    const { swarms } = await this.hub.call<{ readonly swarms: ReadonlyArray<HubSwarm> }>(
      "swarm.list",
    );
    this.crew = { ...this.crew, swarms };
  }

  #membersOf(swarm: string): ReadonlyArray<HubThread> {
    return [...this.threads.values()].filter((thread) => thread.swarm === swarm);
  }

  #putSwarm(id: string): void {
    const swarm = this.swarm(id);
    if (swarm) this.putThread(swarmRow(swarm, this.#membersOf(id)));
  }

  /** A swarm's board, its state or one of its members moved. */
  async #swarmMoved(id: string): Promise<void> {
    const known = this.swarm(id) !== undefined;
    await this.#readSwarms();
    this.#putSwarm(id);
    publishCrew(this.environmentId, this.crew);
    // Its members were listed as threads of their own until it was known.
    if (!known) for (const member of this.#membersOf(id)) this.#publishThread(member.id);
    await this.#open.get(roomThreadId(id))?.readRoom(id);
  }

  async #lastPost(room: string): Promise<HubPost | undefined> {
    const { posts } = await this.hub.call<{ readonly posts: ReadonlyArray<HubPost> }>(
      "room.posts",
      { room, limit: 1 },
    );
    return posts[0];
  }

  async #roomMoved(id: string): Promise<void> {
    if (this.swarm(id)) return this.#swarmMoved(id);
    const room = this.crew.rooms.find((held) => held.id === id);
    if (!room) return;
    const last = await this.#lastPost(id);
    this.putThread(roomRow(room, last, last?.from !== "you"));
    await this.#open.get(roomThreadId(id))?.readRoom(id);
  }

  /** Quick chats have no project on the hub; the UI lists them under a stand-in. */
  ensureChats(): void {
    if (!this.projects.has(CHATS_PROJECT_ID)) this.putProject(CHATS_PROJECT);
  }

  /** A thread of no project, listed under the stand-in for it. */
  placed(thread: HubThread): HubThread {
    const project = projectOfThread(thread, this.crew);
    if (project === CHATS_PROJECT_ID) this.ensureChats();
    return { ...thread, project };
  }

  // The sidebar

  threadShell(thread: HubThread) {
    // A member of a swarm that is no longer there is a thread like any other.
    const member = thread.swarm !== undefined && this.swarm(thread.swarm) !== undefined;
    return threadShellOf(member ? thread : { ...thread, swarm: "" }, {
      visitedAt: this.#visits.get(thread.id),
      projection: this.#open.get(thread.id)?.projection,
    });
  }

  shellSnapshot(): OrchestrationV2ShellSnapshot {
    const threads = [...this.threads.values()];
    return {
      schemaVersion: 1,
      snapshotSequence: this.sequence(),
      projects: [...this.projects.values()].map(projectShellOf),
      threads: threads.filter((row) => !row.archived).map((row) => this.threadShell(row)),
      archivedThreads: threads.filter((row) => row.archived).map((row) => this.threadShell(row)),
    };
  }

  watchShell(listener: Listener<OrchestrationV2ShellStreamItem>): () => void {
    this.#shellListeners.add(listener);
    return () => this.#shellListeners.delete(listener);
  }

  #threadMoved(row: HubThread): void {
    this.putThread(row);
    if (row.swarm) this.#putSwarm(row.swarm);
  }

  putThread(row: HubThread): void {
    const thread = this.placed(row);
    this.threads.set(thread.id, thread);
    this.#open.get(thread.id)?.setRow(thread);
    // After the open thread has read the row, so both name the same run.
    queueMicrotask(() => this.#publishThread(thread.id));
  }

  putProject(project: HubProject): void {
    this.projects.set(project.id, project);
    this.#emitShell({
      kind: "project.updated",
      sequence: this.sequence(),
      project: projectShellOf(project),
    });
  }

  removeProject(id: string): void {
    if (!this.projects.delete(id)) return;
    this.#emitShell({
      kind: "project.removed",
      sequence: this.sequence(),
      projectId: ProjectId.make(id),
    });
  }

  visit(threadId: string, at: number): void {
    this.#visits.set(threadId, at);
    writeVisit(threadId, at);
    this.#publishThread(threadId);
  }

  #publishThread(id: string): void {
    const thread = this.threads.get(id);
    if (!thread) return;
    this.#emitShell({
      kind: "thread.updated",
      sequence: this.sequence(),
      location: thread.archived ? "archive" : "active",
      thread: this.threadShell(thread),
    });
  }

  #emitShell(item: OrchestrationV2ShellStreamItem): void {
    for (const listener of this.#shellListeners) listener(item);
  }

  removeThread(id: string): void {
    const thread = this.threads.get(id);
    this.threads.delete(id);
    this.#emitShell({
      kind: "thread.removed",
      sequence: this.sequence(),
      location: thread?.archived ? "archive" : "active",
      threadId: ThreadId.make(id),
    });
  }

  // Open threads

  /** The threads on screen, the one opened last at the end. */
  openThreadIds(): ReadonlyArray<string> {
    return [...this.#open.keys()];
  }

  openThread(id: string): OpenThread | undefined {
    return this.#open.get(id);
  }

  async watchThread(
    id: string,
    listener: Listener<OrchestrationV2ThreadStreamItem>,
  ): Promise<() => void> {
    let open = this.#open.get(id);
    if (!open) {
      open = new OpenThread(this, id);
      this.#open.set(id, open);
    }
    const thread = open;
    thread.listeners.add(listener);
    const release = () => {
      thread.listeners.delete(listener);
      if (thread.listeners.size > 0) return;
      thread.close();
      if (this.#open.get(id) === thread) this.#open.delete(id);
    };
    try {
      await thread.ready;
    } catch (error) {
      release();
      throw error;
    }
    listener(thread.snapshot());
    return release;
  }

  #receive(push: HubPush): void {
    switch (push.k) {
      case "thread":
        return this.#threadMoved(push.thread as HubThread);
      case "thread.removed": {
        const open = this.#open.get(push.id as string);
        if (open?.isFollowedBy(push)) open.end();
        return this.removeThread(push.id as string);
      }
      case "bots":
        return void this.#loadCrew().catch(() => undefined);
      case "room":
      case "room.post.removed":
        return void this.#roomMoved(push.room as string).catch(() => undefined);
      case "swarm":
        return void this.#swarmMoved(push.room as string).catch(() => undefined);
      case "project":
        return this.putProject(push.project as HubProject);
      case "project.removed":
        return this.removeProject(push.id as string);
      default:
        this.#open.get(push.thread as string)?.receive(push);
    }
  }
}
