/** The UI's file, change, project, search and terminal requests. */
import {
  AssetAttachmentNotFoundError,
  AssetWorkspaceAssetNotFoundError,
  AssetWorkspaceResolutionError,
  ExternalLauncherEditorSpawnError,
  FilesystemBrowseError,
  GitCommandError,
  MessageId,
  ORCHESTRATION_V2_WS_METHODS,
  OrchestrationDispatchCommandError,
  OrchestrationSearchThreadsError,
  ProjectId,
  ProjectListEntriesError,
  ProjectMutationError,
  ProjectReadFileError,
  ProjectSearchEntriesError,
  ProjectWriteFileError,
  TerminalCwdStatError,
  TerminalSessionLookupError,
  ThreadId,
  WS_METHODS,
  type TerminalAttachStreamEvent,
  type TerminalMetadataStreamEvent,
  type ThreadWorkspaceDestination,
  type VcsStatusStreamEvent,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { dropFile, holdId } from "./attachments.ts";
import { addProject } from "./commands.ts";
import { CHATS_PROJECT_ID } from "./crew.ts";
import type { HubThread } from "./hub.ts";
import { folderNameOf, newProjectsRoot } from "./newProjects.ts";
import { live, reason, type Handlers } from "./rpc.ts";
import type { HubStore } from "./store.ts";
import { HubTerminals, type OpenInput, type TerminalName } from "./terminals.ts";
import {
  assetPath,
  browse,
  changeProject,
  diffFileContents,
  diffPreview,
  FileProblem,
  folderStatus,
  listFolder,
  readFile,
  revealPath,
  searchFolder,
  writeFile,
  type FolderStatus,
} from "./workspace.ts";

const ASSET_URL_LIFE_MS = 60 * 60_000;
/** A turn ends with several pushes; its folder is read once, after them. */
const STATUS_SETTLE_MS = 400;

const gitProblem = (cwd: string, error: unknown) =>
  new GitCommandError({ operation: "read", command: "git", cwd, detail: reason(error) });

const fileProblem = (cwd: string, relativePath: string, error: unknown) => ({
  cwd,
  relativePath,
  failure: error instanceof FileProblem ? error.failure : ("operation_failed" as const),
  ...(error instanceof FileProblem ? {} : { message: reason(error) }),
});

/** Keeps each folder on screen up to date: it is read again when a thread there changes. */
class FolderStatuses {
  readonly #store: HubStore;
  readonly #watched = new Map<string, Set<(status: FolderStatus) => void>>();
  readonly #due = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(store: HubStore) {
    this.#store = store;
    store.watchShell((item) => {
      if (item.kind !== "thread.updated" || item.thread.status === "running") return;
      const project = this.#store.projects.get(item.thread.projectId);
      const cwd = item.thread.worktreePath ?? project?.root;
      if (cwd && this.#watched.has(cwd)) this.#schedule(cwd);
    });
  }

  #schedule(cwd: string): void {
    clearTimeout(this.#due.get(cwd));
    this.#due.set(
      cwd,
      setTimeout(() => {
        this.#due.delete(cwd);
        void this.read(cwd).catch(() => undefined);
      }, STATUS_SETTLE_MS),
    );
  }

  async read(cwd: string): Promise<FolderStatus> {
    const status = await folderStatus(this.#store, cwd);
    for (const emit of this.#watched.get(cwd) ?? []) emit(status);
    return status;
  }

  async watch(cwd: string, emit: (status: FolderStatus) => void): Promise<() => void> {
    await this.#store.ready;
    emit(await folderStatus(this.#store, cwd));
    const watchers = this.#watched.get(cwd) ?? new Set();
    this.#watched.set(cwd, watchers.add(emit));
    return () => {
      watchers.delete(emit);
      if (watchers.size > 0) return;
      this.#watched.delete(cwd);
      clearTimeout(this.#due.get(cwd));
      this.#due.delete(cwd);
    };
  }
}

interface SearchReply {
  readonly threads: ReadonlyArray<{ readonly id: string }>;
  readonly messages: ReadonlyArray<{
    readonly thread: string;
    readonly msg: string;
    readonly role: string;
    readonly text: string;
    readonly at: number;
  }>;
}

async function searchThreads(store: HubStore, query: string, limit: number) {
  const found = await store.hub.call<SearchReply>("search", { q: query });
  const seen = new Set<string>();
  const matches = found.messages.flatMap((message) => {
    const thread = store.threads.get(message.thread);
    if (!thread || seen.has(thread.id)) return [];
    seen.add(thread.id);
    return [
      {
        threadId: ThreadId.make(thread.id),
        projectId: ProjectId.make(thread.project),
        source: message.role === "user" ? ("user" as const) : ("assistant" as const),
        snippet: message.text.slice(0, 240),
        messageCreatedAt: new Date(message.at).toISOString(),
        messageId: MessageId.make(message.msg),
      },
    ];
  });
  return {
    matches: matches.slice(0, limit),
    threads: found.threads.flatMap(({ id }) => {
      const thread = store.threads.get(id);
      return thread ? [store.threadShell(thread)] : [];
    }),
  };
}

async function moveToProject(
  store: HubStore,
  threadId: string,
  target: ThreadWorkspaceDestination,
) {
  if (target.type !== "project") throw new Error("A thread can only move into a project.");
  const { thread } = await store.hub.call<{ readonly thread: HubThread }>("thread.move_project", {
    thread: threadId,
    project: target.projectId,
  });
  store.putThread(thread);
  return { projectId: target.projectId, cwd: store.projects.get(target.projectId)?.root ?? "/" };
}

export function workspaceHandlers(store: HubStore): Handlers {
  const terminals = new HubTerminals(store);
  const statuses = new FolderStatuses(store);

  const onTerminal = (name: TerminalName, run: () => Promise<void>) =>
    Effect.tryPromise({
      try: run,
      catch: () =>
        new TerminalSessionLookupError({ threadId: name.threadId, terminalId: name.terminalId }),
    });
  const attach = (input: TerminalName & OpenInput) =>
    live<TerminalAttachStreamEvent, TerminalCwdStatError>((emit) =>
      Effect.tryPromise({
        try: async () => {
          await store.ready;
          return terminals.attach(
            { threadId: input.threadId, terminalId: input.terminalId },
            input,
            emit,
          );
        },
        catch: (cause) => new TerminalCwdStatError({ cwd: input.cwd ?? "", cause }),
      }),
    );

  return {
    // Files

    [WS_METHODS.projectsListEntries]: ({ cwd, directoryPath }) =>
      Effect.tryPromise({
        try: async () => ({
          entries: await listFolder(store, cwd, directoryPath),
          truncated: false,
        }),
        catch: (cause) =>
          new ProjectListEntriesError({ cwd, failure: "directory_list_failed", cause }),
      }),

    [WS_METHODS.projectsSearchEntries]: (input) =>
      Effect.tryPromise({
        try: () => searchFolder(store, input),
        catch: (cause) =>
          new ProjectSearchEntriesError({
            cwd: input.cwd,
            queryLength: input.query.length,
            limit: input.limit,
            failure: "search_index_search_failed",
            cause,
          }),
      }),

    [WS_METHODS.projectsReadFile]: ({ cwd, relativePath, allowMissing }) =>
      Effect.tryPromise({
        try: () => readFile(store, cwd, relativePath, allowMissing),
        catch: (error) => new ProjectReadFileError(fileProblem(cwd, relativePath, error)),
      }),

    [WS_METHODS.projectsWriteFile]: ({ cwd, relativePath, contents }) =>
      Effect.tryPromise({
        try: () => writeFile(store, cwd, relativePath, contents),
        catch: (error) => new ProjectWriteFileError(fileProblem(cwd, relativePath, error)),
      }),

    [WS_METHODS.filesystemBrowse]: ({ partialPath, cwd }) =>
      Effect.tryPromise({
        try: () => browse(store, partialPath),
        catch: (cause) =>
          new FilesystemBrowseError({
            partialPath,
            cwd,
            failure: "read_directory_failed",
            pathMissing: reason(cause) === "no such folder",
            cause,
          }),
      }),

    [WS_METHODS.assetsCreateUrl]: ({ resource }) =>
      Effect.tryPromise({
        try: async () => {
          const path = await assetPath(store, resource);
          return path === null ? null : store.hub.fileLink(path);
        },
        catch: (cause) => new AssetWorkspaceResolutionError({ resource, cause }),
      }).pipe(
        Effect.flatMap((path) => {
          if (path !== null) {
            return Effect.succeed({
              relativeUrl: path,
              expiresAt: Date.now() + ASSET_URL_LIFE_MS,
            });
          }
          return Effect.fail(
            resource._tag === "attachment"
              ? new AssetAttachmentNotFoundError({ resource })
              : new AssetWorkspaceAssetNotFoundError({ resource }),
          );
        }),
      ),

    // The page holds a file until its message is sent; see attachments.ts.
    [WS_METHODS.attachmentsCreateUploadUrl]: () =>
      Effect.sync(() => {
        const attachmentId = holdId();
        return {
          attachmentId,
          relativeUrl: `/api/attachments/upload/${attachmentId}`,
          expiresAt: Date.now() + ASSET_URL_LIFE_MS,
        };
      }),

    [WS_METHODS.attachmentsDelete]: ({ attachmentId }) => Effect.sync(() => dropFile(attachmentId)),

    [WS_METHODS.shellOpenInEditor]: ({ cwd, editor }) =>
      Effect.tryPromise({
        try: () => revealPath(store, cwd),
        catch: (cause) =>
          new ExternalLauncherEditorSpawnError({
            editor,
            target: cwd,
            command: "files.reveal",
            args: [],
            cause,
          }),
      }),

    // Projects

    [WS_METHODS.projectsCreateNew]: ({ name }) =>
      Effect.tryPromise({
        try: async () => {
          const root = await newProjectsRoot(store.hub);
          if (root === null) throw new Error("The hub has no folder for new projects.");
          const project = await addProject(store, `${root}/${folderNameOf(name)}`, {
            title: name,
            create: true,
          });
          return { projectId: ProjectId.make(project.id), workspaceRoot: project.root };
        },
        catch: (cause) => new OrchestrationDispatchCommandError({ message: reason(cause), cause }),
      }),

    [WS_METHODS.projectsEnsureScratch]: () =>
      Effect.sync(() => {
        store.ensureChats();
        return { projectId: ProjectId.make(CHATS_PROJECT_ID) };
      }),

    [WS_METHODS.threadsMoveWorkspace]: ({ threadId, target }) =>
      Effect.tryPromise({
        try: () => moveToProject(store, threadId, target),
        catch: (cause) => new OrchestrationDispatchCommandError({ message: reason(cause), cause }),
      }),

    [WS_METHODS.projectsMutate]: (change) =>
      Effect.tryPromise({
        try: () => changeProject(store, change),
        catch: (error) =>
          new ProjectMutationError({ commandId: change.commandId, message: reason(error) }),
      }),

    [ORCHESTRATION_V2_WS_METHODS.searchThreads]: ({ query, limit }) =>
      Effect.tryPromise({
        try: () => searchThreads(store, query, limit ?? 20),
        catch: (error) => new OrchestrationSearchThreadsError({ message: reason(error) }),
      }),

    // Changes

    [WS_METHODS.reviewGetDiffPreview]: (input) =>
      Effect.tryPromise({
        try: () => diffPreview(store, input),
        catch: (error) => gitProblem(input.cwd, error),
      }),

    [WS_METHODS.reviewGetDiffFileContents]: (input) =>
      Effect.tryPromise({
        try: () => diffFileContents(store, input),
        catch: (error) => gitProblem(input.cwd, error),
      }),

    [WS_METHODS.subscribeVcsStatus]: ({ cwd }) =>
      live<VcsStatusStreamEvent, GitCommandError>((emit) =>
        Effect.tryPromise({
          try: () => statuses.watch(cwd, (status) => emit({ _tag: "snapshot", ...status })),
          catch: (error) => gitProblem(cwd, error),
        }),
      ),

    [WS_METHODS.vcsRefreshStatus]: ({ cwd, omitResult }) =>
      Effect.tryPromise({
        try: async () => {
          const { local } = await statuses.read(cwd);
          if (omitResult) return { omitted: true as const };
          return { ...local, hasUpstream: false, aheadCount: 0, behindCount: 0, pr: null };
        },
        catch: (error) => gitProblem(cwd, error),
      }),

    [WS_METHODS.vcsListRefs]: ({ cwd }) =>
      Effect.tryPromise({
        try: async () => {
          const { local } = await folderStatus(store, cwd);
          const refs =
            local.refName === null
              ? []
              : [
                  {
                    name: local.refName,
                    current: true,
                    isDefault: local.isDefaultRef,
                    worktreePath: null,
                  },
                ];
          return {
            refs,
            isRepo: local.isRepo,
            hasPrimaryRemote: false,
            nextCursor: null,
            totalCount: refs.length,
          };
        },
        catch: (error) => gitProblem(cwd, error),
      }),

    // Terminals

    [WS_METHODS.terminalOpen]: (input) =>
      Effect.tryPromise({
        try: () =>
          terminals.open({ threadId: input.threadId, terminalId: input.terminalId }, input),
        catch: (cause) => new TerminalCwdStatError({ cwd: input.cwd, cause }),
      }),

    [WS_METHODS.terminalAttach]: (input) =>
      attach({ ...input, restart: input.restartIfNotRunning }),

    [WS_METHODS.terminalObserve]: (input) => attach(input),

    [WS_METHODS.terminalWrite]: ({ data, binary, ...name }) =>
      onTerminal(name, () => terminals.write(name, data, binary === true)),

    [WS_METHODS.terminalResize]: ({ cols, rows, ...name }) =>
      onTerminal(name, () => terminals.resize(name, cols, rows)),

    // The shell clears its own screen and draws its prompt again.
    [WS_METHODS.terminalClear]: (name) =>
      onTerminal(name, () => terminals.write(name, "\f", false)),

    [WS_METHODS.terminalClose]: ({ threadId, terminalId }) =>
      Effect.promise(() => terminals.close(threadId, terminalId)),

    [WS_METHODS.subscribeTerminalMetadata]: () =>
      live<TerminalMetadataStreamEvent>((emit) =>
        Effect.promise(async () => {
          await store.ready;
          return terminals.watchMetadata(emit);
        }),
      ),
  };
}
