/**
 * Swarms: several agents on one goal, talking on one board (docs/SWARM.md). A swarm is a room
 * whose members are threads, so it opens in the chat view as a room does.
 */
import type { ProviderInstanceId } from "@t3tools/contracts";

import type { HubConnection, HubEntry, HubThread } from "./hub.ts";
import { CREW_PROJECT_ID, roomThreadId } from "./crew.ts";
import { hubModel, hubProviderForInstance } from "./map.ts";

export const MIN_MEMBERS = 2;
export const MAX_MEMBERS = 8;
/** An ended swarm stays listed this long, or until it is opened. */
const ENDED_LISTED_MS = 24 * 60 * 60 * 1000;

export type SwarmState = "active" | "paused" | "stopped" | "done";

export interface HubSwarm {
  readonly id: string;
  readonly name: string;
  readonly project: string;
  readonly goal: string;
  readonly state: SwarmState;
  readonly reason: string;
  readonly members: number;
  readonly last: number;
}

export interface SwarmMember {
  readonly member: string;
  readonly thread: string;
  readonly name: string;
  readonly color: string;
  readonly role: string | null;
  readonly provider: string;
  readonly model: string;
  readonly state: string;
}

export interface SwarmPost {
  readonly id: string;
  readonly from: string;
  readonly thread: string;
  readonly text: string;
  readonly tags: ReadonlyArray<string>;
  readonly files: ReadonlyArray<string>;
  readonly images?: ReadonlyArray<string>;
  readonly guard: boolean;
  readonly at: number;
}

export interface SwarmNeed {
  readonly line: string;
  readonly actions: ReadonlyArray<{
    readonly label: string;
    readonly act: string;
    readonly thread: string;
  }>;
}

export interface SwarmBoard {
  readonly room: {
    readonly id: string;
    readonly name: string;
    readonly project: string;
    readonly goal: string;
    readonly state: SwarmState;
    readonly reason: string;
    readonly need: SwarmNeed | null;
  };
  readonly members: ReadonlyArray<SwarmMember>;
  readonly posts: ReadonlyArray<SwarmPost>;
  readonly claims: ReadonlyArray<{
    readonly post: string;
    readonly thread: string;
    readonly files: ReadonlyArray<string>;
    readonly state: "held" | "waiting";
  }>;
}

export const hasEnded = ({ state }: { readonly state: SwarmState }): boolean =>
  state === "stopped" || state === "done";

/** What a swarm's row says: that it needs the person, then that a member failed, then that they work. */
function rowState(
  swarm: HubSwarm,
  members: ReadonlyArray<HubThread>,
): Pick<HubThread, "state" | "status" | "waiting"> {
  const some = (state: HubThread["state"]) => members.some((member) => member.state === state);
  if (hasEnded(swarm)) {
    return { state: "idle", status: swarm.state === "done" ? "finished" : "inactive", waiting: 0 };
  }
  const held = swarm.state === "paused";
  // One the person paused is as they left it.
  if ((held && swarm.reason !== "person") || some("asking")) {
    return { state: "asking", status: "", waiting: 1 };
  }
  if (some("failed")) return { state: "failed", status: "failed", waiting: 0 };
  return { state: !held && some("working") ? "working" : "idle", status: "inactive", waiting: 0 };
}

export const swarmRow = (swarm: HubSwarm, members: ReadonlyArray<HubThread>): HubThread => ({
  id: roomThreadId(swarm.id),
  project: CREW_PROJECT_ID,
  title: swarm.name,
  ...rowState(swarm, members),
  updatedAt: swarm.last,
  pinned: false,
  settled: false,
  archived: false,
  provider: "claude",
  model: "",
  preview: swarm.goal || swarm.name,
});

const quoted = (file: string) => `\`${file}\``;

/** A swarm's board as a thread's entries: what the hub says itself is a note, as in any thread. */
export function swarmEntries(posts: ReadonlyArray<SwarmPost>): ReadonlyArray<HubEntry> {
  return posts.map((post) => {
    // A note is one line; the opening one can carry the first message too.
    if (post.guard) {
      const kind = post.text.includes("\n") ? "assistant" : "note";
      return { id: post.id, kind, text: post.text, at: post.at };
    }
    const files = post.files.length > 0 ? post.files.map(quoted).join(", ") : null;
    const images = post.images?.length ? { images: post.images } : {};
    if (post.from === "you" && post.thread === "") {
      const text = files === null ? post.text : `${post.text}\n\n${files}`;
      return { id: post.id, kind: "user", text, at: post.at, ...images };
    }
    const tags = post.tags.length > 0 ? ` (${post.tags.join(", ")})` : "";
    const text = [`**${post.from}**${tags}`, post.text, files].filter(Boolean).join("\n\n");
    return { id: post.id, kind: "assistant", text, at: post.at, ...images };
  });
}

/** Listed beside the bots: the live ones, and one that ended lately until it has been looked at. */
export const isSwarmListed = (swarm: HubSwarm, visitedAt: number, now: number): boolean =>
  !hasEnded(swarm) || (swarm.last > visitedAt && now - swarm.last < ENDED_LISTED_MS);

// Requests

/** The posts are the chat's; what is beside it needs the swarm and its members. */
const NEWEST_POST = 1;

/** A room's board; null for one that is no swarm. */
export async function readSwarm(hub: HubConnection, room: string): Promise<SwarmBoard | null> {
  const board = await hub.call<SwarmBoard & { readonly room: { readonly kind: string } }>(
    "swarm.get",
    { room, limit: NEWEST_POST },
  );
  return board.room.kind === "swarm" ? board : null;
}

export interface NewMember {
  readonly provider: string;
  readonly model?: string;
  readonly role?: string;
}

/** Which agent and model a member runs on, as the UI names them. */
export interface AgentChoice {
  readonly instance: ProviderInstanceId;
  readonly model: string;
}

export function memberOf(choice: AgentChoice, role: string): NewMember {
  const model = hubModel(choice.model);
  return {
    provider: hubProviderForInstance(choice.instance),
    ...(model ? { model } : {}),
    ...(role.trim() ? { role: role.trim() } : {}),
  };
}

export interface NewSwarm {
  readonly project: string;
  readonly topic: string;
  readonly goal?: string;
  readonly seed?: string;
  readonly members: ReadonlyArray<NewMember>;
}

export interface SwarmStarted {
  readonly room: string;
  /** A line for each member that could not start. */
  readonly failed: ReadonlyArray<string>;
}

/** Starting a swarm starts every member's agent. */
const START_TIMEOUT_MS = 120_000;

export const createSwarm = (hub: HubConnection, input: NewSwarm): Promise<SwarmStarted> =>
  hub.call<SwarmStarted>("swarm.create", { ...input }, START_TIMEOUT_MS);

export const postToSwarm = (hub: HubConnection, room: string, text: string, clientId: string) =>
  hub.call("swarm.post", { room, text, clientId });

export interface SwarmActReply {
  /** What to show next: `thread:<id>`, or `account:<id>` for that account's sign-in. */
  readonly open?: string;
}

export const actOnSwarm = (
  hub: HubConnection,
  room: string,
  action: string,
  more: { readonly thread?: string; readonly member?: NewMember } = {},
): Promise<SwarmActReply> =>
  hub.call<SwarmActReply>("swarm.act", { room, action, ...more }, START_TIMEOUT_MS);
