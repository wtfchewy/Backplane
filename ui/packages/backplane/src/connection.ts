/**
 * Opens hub connections. The UI asks who the server is before it opens its socket; the answer
 * is in the hub's first frame, so that connection is kept for the socket that follows.
 */
import { HubConnection, type HubHello } from "./hub.ts";
import { hubSocketUrl, type HubAddress } from "./host.ts";
import type { HubStore } from "./store.ts";

/** A connection nobody took by then is closed, such as one opened by a plain status check. */
const KEEP_WARM_MS = 20_000;

const warm = new Map<string, HubConnection>();

function open(url: string): HubConnection {
  const connection = new HubConnection(url);
  connection.onClose(() => {
    if (warm.get(url) === connection) warm.delete(url);
  });
  return connection;
}

export function takeConnection(address: HubAddress): HubConnection {
  const url = hubSocketUrl(address);
  const connection = warm.get(url) ?? open(url);
  warm.delete(url);
  return connection;
}

/** The hub's own description, from its first frame. */
export async function hubHello(address: HubAddress): Promise<HubHello> {
  const url = hubSocketUrl(address);
  let connection = warm.get(url);
  if (connection === undefined) {
    const opened = open(url);
    connection = opened;
    warm.set(url, opened);
    setTimeout(() => {
      if (warm.get(url) === opened) opened.close();
    }, KEEP_WARM_MS);
  }
  return connection.hello;
}

// The connections the UI's sessions run on, for what T3's RPC group has no method for: the viewers.

interface LiveHub {
  readonly environmentId: string;
  readonly connection: HubConnection;
  readonly store: HubStore;
}

/** One for each paired hub on a phone; the browser has only its page's own. */
let live: ReadonlyArray<LiveHub> = [];
const liveListeners = new Set<() => void>();

const setLive = (next: ReadonlyArray<LiveHub>) => {
  live = next;
  for (const listener of liveListeners) listener();
};

export function publishLiveHub(connection: HubConnection, store: HubStore): void {
  const environmentId = store.environmentId;
  setLive([
    ...live.filter((hub) => hub.environmentId !== environmentId),
    { environmentId, connection, store },
  ]);
  connection.onClose(() => {
    if (live.some((hub) => hub.connection === connection)) {
      setLive(live.filter((hub) => hub.connection !== connection));
    }
  });
}

const find = (environmentId?: string) =>
  environmentId === undefined
    ? live.at(-1)
    : live.find((hub) => hub.environmentId === environmentId);

/** The hub of an environment, or the last connected one where there is only ever one. */
export const liveHub = (environmentId?: string): HubConnection | undefined =>
  find(environmentId)?.connection;

/** What the hub's connection holds: a thread's entries carry more than T3's messages do. */
export const liveHubStore = (environmentId?: string): HubStore | undefined =>
  find(environmentId)?.store;

export function watchLiveHub(listener: () => void): () => void {
  liveListeners.add(listener);
  return () => liveListeners.delete(listener);
}
