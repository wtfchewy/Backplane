/**
 * The far end of the UI's socket, running beside it.
 *
 * The UI speaks one typed RPC group. This answers it with Effect's own RPC server, so every
 * reply is checked and encoded by the contract's schemas, and the handlers below translate to
 * the hub's data/1 requests. `BackplaneSocket` is what the UI opens in place of a WebSocket.
 */
import {
  EnvironmentAuthorizationError,
  KeybindingsConfigError,
  MessageId,
  ORCHESTRATION_V2_WS_METHODS,
  OrchestrationV2DispatchCommandError,
  OrchestrationV2GetShellSnapshotError,
  OrchestrationV2GetThreadProjectionError,
  OrchestrationV2SearchThreadError,
  OrchestrationV2ThreadLaunchError,
  RpcScopeAuthorization,
  ServerSettingsError,
  ThreadId,
  WS_METHODS,
  WsRpcGroup,
  type KeybindingRule,
  type OrchestrationV2SearchThreadInput,
  type OrchestrationV2ShellStreamItem,
  type OrchestrationV2ThreadStreamItem,
  type ServerConfigStreamEvent,
  type ServerSettings,
} from "@t3tools/contracts";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import type { Rpc, RpcGroup } from "effect/rpc";
import { RpcSchema, RpcSerialization, RpcServer } from "effect/rpc";
import type { FromClientEncoded, FromServerEncoded } from "effect/rpc/RpcMessage";
import type * as Socket from "effect/socket/Socket";
import * as Stream from "effect/Stream";

import { createThread, runCommand, sendMessage } from "./commands.ts";
import { publishLiveHub, takeConnection } from "./connection.ts";
import { descriptorOf, serverConfigOf } from "./environment.ts";
import type { HubAddress } from "./host.ts";
import type { HubConnection, HubHello } from "./hub.ts";
import { resolveKeybindings, withKeybinding, withoutKeybinding } from "./keybindings.ts";
import { projectionOf } from "./map.ts";
import { randomUUID } from "./random.ts";
import { live, reason, type Handlers, type WsRpcs } from "./rpc.ts";
import { readKeybindings, readSettings, writeKeybindings, writeSettings } from "./storage.ts";
import { newProjectsRoot } from "./newProjects.ts";
import { saveFavorites, sharedSettingsFrom, sharedSettingsOf } from "./sharedSettings.ts";
import { HubStore } from "./store.ts";
import { findInThread } from "./threadFind.ts";
import { workspaceHandlers } from "./workspaceHandlers.ts";

const CLIENT_ID = 0;

function handlersFor(hello: HubHello, store: HubStore): Handlers {
  store.environmentId = descriptorOf(hello).environmentId;
  let settings: ServerSettings = { ...readSettings(), ...sharedSettingsOf(hello) };
  const configListeners = new Set<(event: ServerConfigStreamEvent) => void>();
  let changedKeybindings = readKeybindings();
  let projectsRoot: string | null = null;
  const ready = Promise.all([
    store.ready,
    newProjectsRoot(store.hub).then((root) => {
      projectsRoot = root;
    }),
  ]);
  const config = () => ({
    ...serverConfigOf(hello, store.providers, settings, resolveKeybindings(changedKeybindings)),
    ...(projectsRoot === null ? {} : { newProjectsRoot: projectsRoot }),
  });
  const saveSettings = (next: ServerSettings) => {
    settings = next;
    writeSettings(next);
    for (const emit of configListeners) {
      emit({ version: 1, type: "settingsUpdated", payload: { settings: next } });
    }
    return next;
  };
  store.hub.onPush((push) => {
    const changed = sharedSettingsFrom(push);
    if (changed) saveSettings({ ...settings, ...changed });
  });
  const saveKeybindings = (changed: ReadonlyArray<KeybindingRule>) => {
    changedKeybindings = changed;
    writeKeybindings(changed);
    const payload = { keybindings: resolveKeybindings(changed), issues: [] };
    for (const emit of configListeners) emit({ version: 1, type: "keybindingsUpdated", payload });
    return payload;
  };

  const refreshProviders = async () => {
    await store.loadProviders();
    for (const emit of configListeners) {
      emit({
        version: 1,
        type: "providerStatuses",
        payload: { providers: [...store.providers] },
      });
    }
  };

  // An agent was connected, or the last one signed out: what can be sent to changed with it.
  store.hub.onProviderNotice(() => void refreshProviders().catch(() => undefined));

  return {
    ...workspaceHandlers(store),

    [WS_METHODS.serverProbe]: () => Effect.succeed({ serverTime: new Date().toISOString() }),

    [WS_METHODS.serverGetConfig]: () =>
      Effect.promise(() => ready).pipe(Effect.map(() => config())),

    [WS_METHODS.subscribeServerConfig]: () =>
      live<ServerConfigStreamEvent>((emit) =>
        Effect.promise(async () => {
          await ready;
          configListeners.add(emit);
          emit({ version: 1, type: "snapshot", config: config() });
          return () => configListeners.delete(emit);
        }),
      ),

    [WS_METHODS.serverUpdateSettings]: ({ patch }) =>
      Effect.tryPromise({
        try: async () => {
          const starred = await saveFavorites(store.hub, patch);
          return saveSettings({ ...applyServerSettingsPatch(settings, patch), ...starred });
        },
        catch: (cause) =>
          new ServerSettingsError({ settingsPath: "backplane", operation: "write-file", cause }),
      }),

    [WS_METHODS.serverUpsertKeybinding]: (input) =>
      Effect.suspend(() => {
        const changed = withKeybinding(changedKeybindings, input);
        return changed
          ? Effect.succeed(saveKeybindings(changed))
          : Effect.fail(
              new KeybindingsConfigError({
                configPath: "this browser",
                detail: "The shortcut could not be read.",
              }),
            );
      }),

    [WS_METHODS.serverRemoveKeybinding]: (input) =>
      Effect.sync(() => saveKeybindings(withoutKeybinding(changedKeybindings, input))),

    [ORCHESTRATION_V2_WS_METHODS.subscribeShell]: ({ requestCompletionMarker }) =>
      live<OrchestrationV2ShellStreamItem, OrchestrationV2GetShellSnapshotError>((emit) =>
        Effect.tryPromise({
          try: async () => {
            await store.ready;
            const stop = store.watchShell(emit);
            emit({ kind: "snapshot", snapshot: store.shellSnapshot() });
            if (requestCompletionMarker) emit({ kind: "synchronized" });
            return stop;
          },
          catch: (error) => new OrchestrationV2GetShellSnapshotError({ message: reason(error) }),
        }),
      ),

    [ORCHESTRATION_V2_WS_METHODS.subscribeThread]: ({ threadId, requestCompletionMarker }) =>
      live<OrchestrationV2ThreadStreamItem, OrchestrationV2GetThreadProjectionError>((emit) =>
        Effect.tryPromise({
          try: async () => {
            const stop = await store.watchThread(threadId, emit);
            if (requestCompletionMarker) emit({ kind: "synchronized" });
            return stop;
          },
          catch: (error) =>
            new OrchestrationV2GetThreadProjectionError({ threadId, message: reason(error) }),
        }),
      ),

    [ORCHESTRATION_V2_WS_METHODS.getThreadProjection]: ({ threadId }) =>
      Effect.tryPromise({
        try: async () => {
          const stop = await store.watchThread(threadId, () => undefined);
          const { projection } = store.openThread(threadId)!;
          stop();
          return projection!;
        },
        catch: (error) =>
          new OrchestrationV2GetThreadProjectionError({ threadId, message: reason(error) }),
      }),

    [ORCHESTRATION_V2_WS_METHODS.searchThread]: (input) =>
      Effect.tryPromise({
        try: () => find(store, input),
        catch: (cause) => new OrchestrationV2SearchThreadError({ cause }),
      }),

    [ORCHESTRATION_V2_WS_METHODS.searchThreadStream]: (input) =>
      Stream.fromEffect(
        Effect.tryPromise({
          try: () => find(store, input),
          catch: (cause) => new OrchestrationV2SearchThreadError({ cause }),
        }),
      ),

    [WS_METHODS.serverRefreshProviders]: () =>
      Effect.promise(async () => {
        await refreshProviders().catch(() => undefined);
        return { providers: [...store.providers] };
      }),

    // The hub counts the phones and browsers that are connected by itself.
    [WS_METHODS.serverReportClientActivity]: () => Effect.void,

    [ORCHESTRATION_V2_WS_METHODS.getArchivedShellSnapshot]: () =>
      Effect.sync(() => {
        const snapshot = store.shellSnapshot();
        return {
          schemaVersion: snapshot.schemaVersion,
          snapshotSequence: snapshot.snapshotSequence,
          projects: snapshot.projects,
          threads: snapshot.archivedThreads,
        };
      }),

    [ORCHESTRATION_V2_WS_METHODS.dispatchCommand]: (command) =>
      Effect.tryPromise({
        try: () => runCommand(store, command),
        catch: (error) =>
          new OrchestrationV2DispatchCommandError({
            commandId: command.commandId,
            commandType: command.type,
            message: reason(error),
          }),
      }).pipe(Effect.map(() => ({ sequence: store.sequence() }))),

    [ORCHESTRATION_V2_WS_METHODS.launchThread]: (input) =>
      Effect.tryPromise({
        try: async () => {
          const id = input.threadId ?? ThreadId.make(randomUUID());
          const known = store.threads.get(id);
          const thread =
            known ??
            (await createThread(store, {
              id,
              projectId: input.projectId,
              title: input.title,
              modelSelection: input.modelSelection,
              runtimeMode: input.runtimeMode,
              environment: input.workspaceStrategy.type === "worktree" ? "worktree" : "local",
            }));
          if (input.initialMessage) {
            await sendMessage(store, thread.id, {
              ...input.initialMessage,
              id: input.initialMessage.messageId ?? MessageId.make(randomUUID()),
            });
          }
          return {
            threadId: ThreadId.make(thread.id),
            projection: projectionOf(thread, [], { environmentId: store.environmentId }),
            resumed: known !== undefined,
            sequence: store.sequence(),
          };
        },
        catch: (error) =>
          new OrchestrationV2ThreadLaunchError({
            commandId: input.commandId,
            projectId: input.projectId,
            message: reason(error),
          }),
      }),
  };
}

async function find(store: HubStore, input: OrchestrationV2SearchThreadInput) {
  const stop = await store.watchThread(input.threadId, () => undefined);
  try {
    const { projection } = store.openThread(input.threadId)!;
    const thread = store.threads.get(input.threadId);
    const cwd = thread?.worktree || store.projects.get(thread?.project ?? "")?.root;
    return findInThread(projection!, input, cwd || undefined);
  } finally {
    stop();
  }
}

const warned = new Set<string>();

/** What the hub has no answer for yet: a stream stays open and quiet, a request says so. */
function unsupported(method: string, streams: boolean) {
  return () => {
    if (!warned.has(method)) {
      warned.add(method);
      console.debug(`[backplane] ${method} is not connected to the hub yet`);
    }
    return streams
      ? Stream.never
      : Effect.fail(
          new EnvironmentAuthorizationError({
            message: "Backplane does not support this yet.",
            requiredScope: "orchestration:operate",
          }),
        );
  };
}

function completeHandlers(handlers: Handlers) {
  const given = handlers as Readonly<Record<string, unknown>>;
  return Object.fromEntries(
    [...WsRpcGroup.requests].map(([method, rpc]) => [
      method,
      given[method] ?? unsupported(method, RpcSchema.isStreamSchema(rpc.successSchema)),
    ]),
  );
}

/** Named here because inferring it over every method is deeper than the compiler goes. */
const layerHandlers = (handlers: Handlers) =>
  (WsRpcGroup as unknown as RpcGroup.RpcGroup<Rpc.Any>).toLayer(
    completeHandlers(handlers) as unknown as RpcGroup.HandlersFrom<Rpc.Any>,
  ) as unknown as Layer.Layer<Rpc.ToHandler<WsRpcs>>;

// The grant was checked by the hub when it accepted this browser's connection.
const layerAuthorized = Layer.succeed(RpcScopeAuthorization)((effect) => effect);

interface ServerLink {
  readonly receive: (data: string) => void;
  readonly stop: () => void;
}

function serve(handlers: Handlers, send: (data: string) => void): ServerLink {
  const serialization = RpcSerialization.json;
  const parser = serialization.makeUnsafe();
  let write: ((clientId: number, message: FromClientEncoded) => Effect.Effect<void>) | undefined;
  const early: Array<FromClientEncoded> = [];
  const deliver = (message: FromClientEncoded) => {
    if (write) Effect.runFork(write(CLIENT_ID, message));
    else early.push(message);
  };

  const layerProtocol = Layer.effect(
    RpcServer.Protocol,
    Effect.gen(function* () {
      const disconnects = yield* Queue.make<number>();
      return yield* RpcServer.Protocol.make((writeRequest) => {
        write = writeRequest;
        for (const message of early.splice(0)) deliver(message);
        return Effect.succeed({
          disconnects,
          send: (_clientId: number, response: FromServerEncoded) =>
            Effect.sync(() => {
              const encoded = parser.encode(response);
              if (encoded !== undefined) send(encoded as string);
            }),
          end: () => Effect.void,
          clientIds: Effect.succeed(new Set([CLIENT_ID])),
          initialMessage: Effect.succeed(Option.none()),
          supportsAck: true,
          supportsTransferables: false,
          supportsSpanPropagation: true,
          supportsNotifications: true,
          codecFor: serialization.codecFor,
        });
      });
    }),
  );

  const fiber = Effect.runFork(
    RpcServer.make(WsRpcGroup, { disableTracing: true, disableFatalDefects: true }).pipe(
      Effect.provide(Layer.mergeAll(layerProtocol, layerAuthorized, layerHandlers(handlers))),
      Effect.scoped,
    ),
  );
  return {
    receive: (data) => {
      for (const message of parser.decode(data) as ReadonlyArray<FromClientEncoded>) {
        deliver(message);
      }
    },
    stop: () => void Effect.runFork(Fiber.interrupt(fiber)),
  };
}

type SocketEvent = "open" | "message" | "error" | "close";
type SocketListener = (event: Socket.WebSocketEvent) => void;

/** A WebSocket to this app's own server. It is open while its hub connection is. */
export class BackplaneSocket implements Socket.WebSocketLike {
  readyState: number = WebSocket.CONNECTING;
  readonly #listeners = new Map<SocketEvent, Map<SocketListener, boolean>>();
  readonly #hub: HubConnection;
  #link: ServerLink | undefined;

  constructor(address: HubAddress) {
    this.#hub = takeConnection(address);
    this.#hub.onClose(() => this.#closed(1006, "The hub closed the connection."));
    void this.#hub.hello.then(
      (hello) => {
        if (this.readyState !== WebSocket.CONNECTING) return;
        const store = new HubStore(this.#hub);
        this.#link = serve(handlersFor(hello, store), (data) =>
          this.#dispatch("message", { data }),
        );
        this.readyState = WebSocket.OPEN;
        this.#dispatch("open", {});
        publishLiveHub(this.#hub, store);
      },
      () => undefined,
    );
  }

  addEventListener(type: SocketEvent, listener: SocketListener, options?: { once?: boolean }) {
    const listeners = this.#listeners.get(type) ?? new Map<SocketListener, boolean>();
    listeners.set(listener, options?.once === true);
    this.#listeners.set(type, listeners);
  }

  removeEventListener(type: SocketEvent, listener: SocketListener) {
    this.#listeners.get(type)?.delete(listener);
  }

  send(data: string | Uint8Array<ArrayBuffer>) {
    this.#link?.receive(typeof data === "string" ? data : new TextDecoder().decode(data));
  }

  close(code = 1000, why = "") {
    this.#closed(code, why);
    this.#hub.close();
  }

  #closed(code: number, why: string) {
    if (this.readyState === WebSocket.CLOSED) return;
    const opened = this.readyState === WebSocket.OPEN;
    this.readyState = WebSocket.CLOSED;
    this.#link?.stop();
    if (!opened) this.#dispatch("error", {});
    this.#dispatch("close", { code, reason: why });
  }

  #dispatch(type: SocketEvent, event: Socket.WebSocketEvent) {
    const listeners = this.#listeners.get(type);
    if (!listeners) return;
    // A copy: a listener may add or remove others while it runs.
    for (const [listener, once] of Array.from(listeners)) {
      if (once) listeners.delete(listener);
      listener(event);
    }
  }
}
