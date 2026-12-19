/**
 * The crew: the hub's bots and the rooms they talk in. A bot's chat is a thread like any other.
 * A room is shown as one too, so both open in the chat view; its id says which it is.
 */
import { randomUUID } from "./random.ts";
import type { HubConnection, HubEntry, HubProject, HubThread } from "./hub.ts";
import type { HubSwarm } from "./swarm.ts";

export interface HubBot {
  readonly id: string;
  readonly name: string;
  readonly thread: string;
  readonly look: number;
  readonly color: string;
  readonly uber: boolean;
  readonly delete: boolean;
  readonly ask?: { readonly title: string; readonly body: string; readonly yes: string };
}

export interface HubRoom {
  readonly id: string;
  readonly name: string;
  readonly members: ReadonlyArray<string>;
  readonly delete: boolean;
}

export interface HubPost {
  readonly id: string;
  readonly from: string;
  readonly text: string;
  readonly at: number;
}

export interface Crew {
  readonly bots: ReadonlyArray<HubBot>;
  readonly rooms: ReadonlyArray<HubRoom>;
  readonly swarms: ReadonlyArray<HubSwarm>;
}

export const NO_CREW: Crew = { bots: [], rooms: [], swarms: [] };

// A thread of no project gets one of these, for the chat view to have a project to name.

export const CREW_PROJECT_ID = "crew";
/** The hub's own name for its quick chats, the threads outside any project. */
export const CHATS_PROJECT_ID = "chats";

export const isCrewProject = (projectId: string | null | undefined) =>
  projectId === CREW_PROJECT_ID;

export const CHATS_PROJECT: HubProject = {
  id: CHATS_PROJECT_ID,
  title: "No project",
  root: "/no-project",
  updatedAt: 0,
};

export const CREW_PROJECT: HubProject = {
  id: CREW_PROJECT_ID,
  title: "Crew",
  root: "/crew",
  updatedAt: 0,
};

/** Chats from before version 0.15, which the hub keeps and lists apart (`history.list`). */
const OLD_CHATS_PROJECT_ID = "scratch";

/** The project a thread is listed under; the hub leaves it empty for one that has none. */
export function projectOfThread(thread: HubThread, crew: Crew): string {
  if (thread.project === OLD_CHATS_PROJECT_ID) return CHATS_PROJECT_ID;
  if (thread.project) return thread.project;
  return crew.bots.some((bot) => bot.thread === thread.id) ? CREW_PROJECT_ID : CHATS_PROJECT_ID;
}

/** The row of a bot whose chat the hub leaves out of its list, having nothing in it yet. */
export const quietBotRow = (bot: HubBot): HubThread => ({
  id: bot.thread,
  project: CREW_PROJECT_ID,
  title: bot.name,
  state: "idle",
  status: "inactive",
  updatedAt: 0,
  pinned: false,
  settled: false,
  archived: false,
  provider: "claude",
  model: "",
  waiting: 0,
});

// Rooms

const ROOM_PREFIX = "room:";

export const roomThreadId = (room: string) => `${ROOM_PREFIX}${room}`;

/** The room a thread stands for, or null for a real thread. */
export const roomOfThread = (threadId: string | null | undefined): string | null =>
  threadId?.startsWith(ROOM_PREFIX) ? threadId.slice(ROOM_PREFIX.length) : null;

/**
 * What there is to work in beside a chat. A room has no folder; a quick chat gets one of its own
 * once it starts, which only its terminal opens.
 */
export function placeOf(
  projectId: string | undefined,
  thread: { readonly id: string | undefined; readonly started: boolean; readonly folder: boolean },
): { readonly terminal: boolean; readonly files: boolean } {
  if (projectId === undefined || roomOfThread(thread.id) !== null) {
    return { terminal: false, files: false };
  }
  if (projectId !== CHATS_PROJECT_ID) return { terminal: true, files: true };
  return { terminal: thread.started, files: thread.folder };
}

/** A bot and a room are looked after in the crew's own list; these work on any conversation. */
const CREW_MENU = new Set(["popout", "find", "context", "mark-unread", "copy-thread"]);

export function menuItemsOf<T extends { readonly id: string }>(
  projectId: string,
  items: ReadonlyArray<T>,
): ReadonlyArray<T> {
  return isCrewProject(projectId) ? items.filter(({ id }) => CREW_MENU.has(id)) : items;
}

/** The hub's events count seconds, its rows milliseconds. */
const millis = (at: number) => (at < 1e12 ? at * 1000 : at);

/** A room as a thread's row. `last` is its newest post; `news` marks it as not seen yet. */
export function roomRow(room: HubRoom, last: HubPost | undefined, news: boolean): HubThread {
  return {
    id: roomThreadId(room.id),
    project: CREW_PROJECT_ID,
    title: room.name,
    state: "idle",
    status: news ? "finished" : "inactive",
    updatedAt: last ? millis(last.at) : 0,
    pinned: false,
    settled: false,
    archived: false,
    provider: "claude",
    model: "",
    waiting: 0,
    preview: last?.text ?? "",
  };
}

/** A room's posts as a thread's entries: the person's are theirs, a bot's begins with its name. */
export function roomEntries(posts: ReadonlyArray<HubPost>): ReadonlyArray<HubEntry> {
  return posts.map((post) => {
    const mine = post.from === "you";
    return {
      id: post.id,
      kind: mine ? "user" : "assistant",
      text: mine ? post.text : `**${post.from}**\n\n${post.text}`,
      at: millis(post.at),
    };
  });
}

/** The sidebar's order: the uberbot, the other bots, the rooms, then the swarms. */
export function crewOrder(crew: Crew): ReadonlyArray<string> {
  const uberFirst = crew.bots.toSorted((a, b) => Number(b.uber) - Number(a.uber));
  return [
    ...uberFirst.map((bot) => bot.thread),
    ...crew.rooms.map((room) => roomThreadId(room.id)),
    ...crew.swarms.map((swarm) => roomThreadId(swarm.id)),
  ];
}

// What the sidebar draws from

/** One for each paired hub on a phone; the browser has only its page's own. */
const crews = new Map<string, Crew>();
let newest = NO_CREW;
const listeners = new Set<() => void>();

export function publishCrew(environmentId: string, next: Crew): void {
  crews.set(environmentId, next);
  newest = next;
  for (const listener of listeners) listener();
}

/** The crew of a hub, or of the last one that said, where there is only ever one. */
export const currentCrew = (environmentId?: string): Crew =>
  environmentId === undefined ? newest : (crews.get(environmentId) ?? NO_CREW);

export function watchCrew(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const LISTED_TIMEOUT_MS = 5000;

// Changes. The hub pushes the new list after each one.

export async function createBot(
  hub: HubConnection,
  input: { readonly name: string; readonly persona: string; readonly uber: boolean },
): Promise<string> {
  const { bot } = await hub.call<{ readonly bot: string }>("bot.create", input);
  return bot;
}

/** Answers how to find the new room in the crew: the hub does not say which one it made. */
export async function createRoom(
  hub: HubConnection,
  name: string,
  members: ReadonlyArray<string>,
  before: Crew,
): Promise<(crew: Crew) => string | undefined> {
  const known = new Set(before.rooms.map((room) => room.id));
  await hub.call("room.create", { name, members });
  return (crew) => {
    const made = crew.rooms.find((room) => !known.has(room.id) && room.name === name);
    return made && roomThreadId(made.id);
  };
}

/** The thread of something just made, once the hub's list has it. */
export function whenListed(
  threadOf: (crew: Crew) => string | undefined,
  environmentId?: string,
): Promise<string | null> {
  return new Promise((resolve) => {
    const finish = (thread: string | null) => {
      clearTimeout(timer);
      stop();
      resolve(thread);
    };
    const look = () => {
      const thread = threadOf(currentCrew(environmentId));
      if (thread) finish(thread);
    };
    const timer = setTimeout(() => finish(null), LISTED_TIMEOUT_MS);
    const stop = watchCrew(look);
    look();
  });
}

export const renameBot = (hub: HubConnection, bot: string, name: string) =>
  hub.call("bot.cat", { bot, name });

export const deleteBot = (hub: HubConnection, bot: string) => hub.call("bot.delete", { bot });
export const deleteRoom = (hub: HubConnection, room: string) => hub.call("room.delete", { room });
export const changeLook = (hub: HubConnection, bot: string) =>
  hub.call("bot.cat", { bot, shuffle: true });

export const postToRoom = (hub: HubConnection, room: string, text: string, id = randomUUID()) =>
  hub.call("room.post", { room, text, clientId: id });
