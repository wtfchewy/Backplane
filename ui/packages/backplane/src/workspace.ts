/**
 * Files, changes and projects. The UI names a place by its folder and the hub by its thread, so
 * each request first finds the thread whose folder it is.
 */
import type {
  AssetResource,
  Project,
  ProjectEntry,
  ProjectMutation,
  ReviewDiffFileContentsInput,
  ReviewDiffPreviewInput,
  ReviewDiffPreviewResult,
  VcsStatusLocalResult,
  VcsStatusRemoteResult,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import { attachmentPath } from "./attachments.ts";
import { addProject } from "./commands.ts";
import { CHATS_PROJECT, CREW_PROJECT, isCrewProject } from "./crew.ts";
import type { HubProject } from "./hub.ts";
import { projectShellOf } from "./map.ts";
import type { HubStore } from "./store.ts";
import { projectHomeThread } from "./views.ts";

const trimFolder = (path: string) => (path.length > 1 ? path.replace(/[\\/]+$/u, "") : path);

/** The hub thread that reads and writes in `cwd`: a worktree's own, else the project's. */
export function threadOfFolder(store: HubStore, cwd: string): string {
  const folder = trimFolder(cwd);
  for (const thread of store.threads.values()) {
    if (thread.worktree && trimFolder(thread.worktree) === folder) return thread.id;
  }
  for (const project of store.projects.values()) {
    if (trimFolder(project.root) === folder) return projectHomeThread(project.id);
  }
  throw new Error("This folder is not in a project on the hub.");
}

/** Shows a file or folder of a project in the file manager of the hub's machine. */
export async function revealPath(store: HubStore, path: string): Promise<void> {
  const target = trimFolder(path);
  const roots = [
    ...[...store.threads.values()].map((thread) => ({ root: thread.worktree, thread: thread.id })),
    ...[...store.projects.values()].map((project) => ({
      root: project.root,
      thread: projectHomeThread(project.id),
    })),
  ].flatMap(({ root, thread }) => (root ? [{ root: trimFolder(root), thread }] : []));
  const [owner] = roots
    .filter(({ root }) => target === root || target.startsWith(`${root}/`))
    .toSorted((a, b) => b.root.length - a.root.length);
  if (!owner) throw new Error("This path is not in a project on the hub.");
  const inside = target.slice(owner.root.length + 1);
  await store.hub.call("files.reveal", {
    thread: owner.thread,
    path: inside,
    how: inside ? "reveal" : "open",
  });
}

/**
 * The thread whose changes `cwd` shows. The hub keeps changes by thread, so threads that share
 * the project's folder are told apart by which one is on screen.
 */
export function changesThreadOf(store: HubStore, cwd: string): string | null {
  const folder = trimFolder(cwd);
  const owns = (id: string) => {
    const thread = store.threads.get(id);
    const root = thread?.worktree || store.projects.get(thread?.project ?? "")?.root;
    return root !== undefined && trimFolder(root) === folder;
  };
  return store.openThreadIds().findLast(owns) ?? null;
}

// Files

export async function listFolder(
  store: HubStore,
  cwd: string,
  directory: string | undefined,
): Promise<ReadonlyArray<ProjectEntry>> {
  const thread = threadOfFolder(store, cwd);
  if (directory === undefined) return withFolders(await findFiles(store, thread));
  const { entries } = await store.hub.call<{
    readonly entries: ReadonlyArray<{ readonly dir: boolean; readonly name: string }>;
  }>("files.entries", { thread, path: directory });
  return entries.map((entry) => ({
    path: directory ? `${directory}/${entry.name}` : entry.name,
    kind: entry.dir ? "directory" : "file",
  }));
}

async function findFiles(store: HubStore, thread: string): Promise<ReadonlyArray<string>> {
  const { files } = await store.hub.call<{ readonly files: ReadonlyArray<string> }>("files.find", {
    thread,
  });
  return files;
}

/** Every file with the folders that hold them, folders first. */
export function withFolders(files: ReadonlyArray<string>): ReadonlyArray<ProjectEntry> {
  const folders = new Set<string>();
  for (const file of files) {
    for (let at = file.lastIndexOf("/"); at > 0; at = file.lastIndexOf("/", at - 1)) {
      folders.add(file.slice(0, at));
    }
  }
  return [
    ...[...folders].sort().map((path) => ({ path, kind: "directory" as const })),
    ...files.map((path) => ({ path, kind: "file" as const })),
  ];
}

/** How well a path answers a search, lower is better, or null when it does not. */
export function pathRank(path: string, query: string): number | null {
  if (query === "") return path.split("/").length;
  const whole = path.toLowerCase();
  const wanted = query.toLowerCase();
  const name = whole.slice(whole.lastIndexOf("/") + 1);
  if (name === wanted) return 0;
  if (name.startsWith(wanted)) return 1;
  if (name.includes(wanted)) return 2;
  if (whole.includes(wanted)) return 3;
  let at = 0;
  for (const letter of wanted) {
    at = whole.indexOf(letter, at) + 1;
    if (at === 0) return null;
  }
  return 4;
}

export async function searchFolder(
  store: HubStore,
  input: {
    readonly cwd: string;
    readonly query: string;
    readonly limit: number;
    readonly kind?: "file" | "directory" | undefined;
    readonly imageOnly?: boolean | undefined;
  },
) {
  const files = await findFiles(store, threadOfFolder(store, input.cwd));
  const ranked = withFolders(files)
    .filter((entry) => input.kind === undefined || entry.kind === input.kind)
    .filter((entry) => !input.imageOnly || /\.(png|jpe?g|gif|webp|svg|avif)$/iu.test(entry.path))
    .flatMap((entry) => {
      const rank = pathRank(entry.path, input.query);
      return rank === null ? [] : [{ entry, rank }];
    })
    .sort((a, b) => a.rank - b.rank || a.entry.path.length - b.entry.path.length);
  return {
    entries: ranked.slice(0, input.limit).map(({ entry }) => entry),
    truncated: ranked.length > input.limit,
  };
}

interface LoadedFile {
  readonly text: string;
  readonly sha: string;
  readonly size: number;
  readonly binary: boolean;
  readonly truncated: boolean;
}

/** What each open file was when it was read; the hub refuses a save over anything newer. */
const readAs = new Map<string, string>();

export class FileProblem extends Error {
  override readonly name = "FileProblem";
  readonly failure: "binary_file" | "path_not_file" | "workspace_path_outside_root";
  constructor(failure: FileProblem["failure"]) {
    super(failure);
    this.failure = failure;
  }
}

export async function readFile(
  store: HubStore,
  cwd: string,
  path: string,
  allowMissing: boolean | undefined,
) {
  const thread = threadOfFolder(store, cwd);
  try {
    const file = await store.hub.call<LoadedFile>("files.load", { thread, path });
    if (file.binary) throw new FileProblem("binary_file");
    readAs.set(`${cwd}\n${path}`, file.sha);
    return {
      relativePath: path,
      contents: file.text,
      byteLength: file.size,
      truncated: file.truncated,
    };
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (allowMissing && text === "no such file") {
      return { relativePath: path, contents: "", byteLength: 0, truncated: false, exists: false };
    }
    if (text === "not a regular file") throw new FileProblem("path_not_file");
    if (text.includes("not in this project")) throw new FileProblem("workspace_path_outside_root");
    throw error;
  }
}

export async function writeFile(store: HubStore, cwd: string, path: string, text: string) {
  const key = `${cwd}\n${path}`;
  const saved = await store.hub.call<{ readonly sha?: string; readonly conflict?: boolean }>(
    "files.act",
    {
      thread: threadOfFolder(store, cwd),
      op: "save",
      path,
      text,
      base: readAs.get(key) ?? "",
    },
  );
  if (saved.conflict) throw new Error("This file changed on disk since you opened it.");
  if (saved.sha !== undefined) readAs.set(key, saved.sha);
  return { relativePath: path };
}

let homeFolder: Promise<string> | undefined;

/** The folders in `partialPath`, or in its parent when it does not end at a folder. */
export async function browse(store: HubStore, partialPath: string) {
  let path = partialPath;
  if (path === "~" || path.startsWith("~/")) {
    homeFolder ??= store.hub
      .call<{ readonly path: string }>("dirs.list")
      .then((reply) => reply.path);
    path = `${await homeFolder}${path.slice(1) || "/"}`;
  }
  const at = path.lastIndexOf("/");
  const wanted = path.slice(at + 1).toLowerCase();
  const listing = await store.hub.call<{
    readonly path: string;
    readonly dirs: ReadonlyArray<string>;
  }>("dirs.list", { path: path.slice(0, at) || "/" });
  const parentPath = listing.path;
  return {
    parentPath,
    entries: listing.dirs
      .filter((name) => name.toLowerCase().startsWith(wanted))
      .map((name) => ({ name, fullPath: `${parentPath === "/" ? "" : parentPath}/${name}` })),
  };
}

/** Where the browser can load a file from, when the hub serves that kind. */
export async function assetPath(store: HubStore, resource: AssetResource): Promise<string | null> {
  switch (resource._tag) {
    case "workspace-file":
    case "media-file":
      return filePath(store, resource.threadId, resource.path);
    case "draft-workspace-file":
      return filePath(store, threadOfFolder(store, resource.cwd), resource.path);
    case "attachment":
      return attachmentPath(store.hub, resource.attachmentId, resource.disposition === "inline");
    default:
      return null;
  }
}

function filePath(store: HubStore, thread: string, path: string): string {
  // The hub takes a path inside the thread's folder.
  const row = store.threads.get(thread);
  const root = trimFolder(row?.worktree || store.projects.get(row?.project ?? "")?.root || "");
  const inside = root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  return `/files/get?${new URLSearchParams({ thread, path: inside.replace(/^\.\//u, "") })}`;
}

// Changes

export interface FileStat {
  readonly path: string;
  readonly previousPath: string | null;
  readonly additions: number;
  readonly deletions: number;
}

/** One unified diff cut into its files. */
export function filesOfDiff(diff: string): ReadonlyArray<FileStat & { readonly patch: string }> {
  return diff
    .split(/^(?=diff --git )/mu)
    .filter((patch) => patch.startsWith("diff --git "))
    .flatMap((patch) => {
      const lines = patch.split("\n");
      const named = (prefix: string) =>
        lines.find((line) => line.startsWith(prefix))?.slice(prefix.length);
      const [, left, right] = /^diff --git a\/(.*) b\/(.*)$/u.exec(lines[0]!) ?? [];
      const path = named("+++ b/") ?? named("rename to ") ?? named("--- a/") ?? right;
      if (path === undefined) return [];
      const previous = named("rename from ") ?? left;
      const hunks = lines.findIndex((line) => line.startsWith("@@"));
      const body = hunks === -1 ? [] : lines.slice(hunks);
      return [
        {
          path,
          previousPath: previous === undefined || previous === path ? null : previous,
          additions: body.filter((line) => line.startsWith("+")).length,
          deletions: body.filter((line) => line.startsWith("-")).length,
          patch,
        },
      ];
    });
}

/** A file as it was before its patch, from how it is now. */
export function beforePatch(now: string, patch: string): string {
  const lines = now.split("\n");
  const before: Array<string> = [];
  let at = 0;
  let inHunk = false;
  for (const line of patch.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/u.exec(line);
    if (hunk) {
      // A hunk that adds nothing names the line before it.
      const start = hunk[2] === "0" ? Number(hunk[1]) : Number(hunk[1]) - 1;
      before.push(...lines.slice(at, start));
      at = start;
      inHunk = true;
    } else if (!inHunk) continue;
    else if (line.startsWith("-")) before.push(line.slice(1));
    else if (line.startsWith("+")) at += 1;
    else if (line.startsWith(" ")) before.push(lines[at++] ?? line.slice(1));
  }
  return [...before, ...lines.slice(at)].join("\n");
}

export async function diffFileContents(store: HubStore, input: ReviewDiffFileContentsInput) {
  const file = filesOfDiff(await diffOf(store, input.cwd)).find(
    ({ path }) => path === input.newPath || path === input.oldPath,
  );
  const now =
    input.changeType === "deleted"
      ? ""
      : (await readFile(store, input.cwd, input.newPath, false)).contents;
  return { oldContents: file ? beforePatch(now, file.patch) : now, newContents: now };
}

function hashOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

async function diffOf(store: HubStore, cwd: string): Promise<string> {
  const thread = changesThreadOf(store, cwd);
  if (thread === null) return "";
  const { diff } = await store.hub.call<{ readonly diff?: string }>("viewer.diff", { thread });
  return diff ?? "";
}

export async function diffPreview(
  store: HubStore,
  input: ReviewDiffPreviewInput,
): Promise<ReviewDiffPreviewResult> {
  const whole = await diffOf(store, input.cwd);
  const wanted = input.file?.path;
  const files = filesOfDiff(whole).filter((file) => wanted === undefined || file.path === wanted);
  const diff = wanted === undefined ? whole : files.map((file) => file.patch).join("");
  const changes = {
    title: "Changes",
    baseRef: null,
    headRef: null,
    diff: input.metadataOnly ? "" : diff,
    ...(input.metadataOnly && { patchesDeferred: true }),
    diffHash: hashOf(diff),
    truncated: false,
    files: files.map(({ patch, ...file }) =>
      input.includeFileFingerprints ? { ...file, fingerprint: hashOf(patch) } : file,
    ),
  };
  return {
    cwd: input.cwd,
    generatedAt: DateTime.makeUnsafe(Date.now()),
    // The hub keeps one answer: everything since the thread started. The panel asks for it as a
    // branch's changes or as uncommitted ones.
    sources: [
      { ...changes, id: "branch-range", kind: "branch-range" },
      { ...changes, id: "working-tree", kind: "working-tree" },
    ],
  };
}

export interface FolderStatus {
  readonly local: VcsStatusLocalResult;
  readonly remote: VcsStatusRemoteResult | null;
}

const NO_REPOSITORY: FolderStatus = {
  local: {
    isRepo: false,
    hasPrimaryRemote: false,
    isDefaultRef: false,
    refName: null,
    hasWorkingTreeChanges: false,
    workingTree: { files: [], insertions: 0, deletions: 0 },
  },
  remote: null,
};

/** A bot's folder holds its own notes, which the hub keeps in a repository of its own. */
function isCrewFolder(store: HubStore, cwd: string): boolean {
  const folder = trimFolder(cwd);
  if (folder === CREW_PROJECT.root) return true;
  return [...store.threads.values()].some(
    (thread) =>
      isCrewProject(thread.project) &&
      thread.worktree !== undefined &&
      trimFolder(thread.worktree) === folder,
  );
}

export async function folderStatus(store: HubStore, cwd: string): Promise<FolderStatus> {
  if (trimFolder(cwd) === CHATS_PROJECT.root || isCrewFolder(store, cwd)) return NO_REPOSITORY;
  const thread = threadOfFolder(store, cwd);
  // A hardware project's files are shown from its main checkout, so the hub names that branch here.
  const worktreeBranch = store.threads.get(thread)?.branch;
  const git = await store.hub.call<{
    readonly repo: boolean;
    readonly branch: string | null;
    readonly remote?: boolean;
  }>("files.git", { thread, path: "" });
  const branch = worktreeBranch || git.branch || null;
  const files = git.repo ? filesOfDiff(await diffOf(store, cwd)) : [];
  const sum = (key: "additions" | "deletions") =>
    files.reduce((total, file) => total + file[key], 0);
  return {
    local: {
      isRepo: git.repo,
      hasPrimaryRemote: git.remote === true,
      isDefaultRef: branch === "main" || branch === "master",
      refName: branch,
      hasWorkingTreeChanges: files.length > 0,
      workingTree: {
        files: files.map((file) => ({
          path: file.path,
          insertions: file.additions,
          deletions: file.deletions,
        })),
        insertions: sum("additions"),
        deletions: sum("deletions"),
      },
    },
    remote: null,
  };
}

// Projects

const projectRecordOf = (project: HubProject): Project => {
  const { hasCustomTitle: _title, ...shell } = projectShellOf(project);
  return { ...shell, deletedAt: null };
};

export async function changeProject(store: HubStore, change: ProjectMutation): Promise<Project> {
  switch (change.type) {
    case "project.create":
      return projectRecordOf(
        await addProject(store, change.workspaceRoot, {
          title: change.title,
          create: change.createWorkspaceRootIfMissing === true,
        }),
      );
    case "project.update": {
      const project = store.projects.get(change.projectId);
      if (!project) throw new Error("This project is not on the hub.");
      if (change.title === undefined) {
        throw new Error("Backplane can only rename a project here so far.");
      }
      await store.hub.call("project.act", {
        project: project.id,
        action: "rename",
        title: change.title,
      });
      const renamed = { ...project, title: change.title };
      store.putProject(renamed);
      return projectRecordOf(renamed);
    }
    case "project.delete": {
      const project = store.projects.get(change.projectId);
      if (!project) throw new Error("This project is not on the hub.");
      await store.hub.call("project.act", { project: project.id, action: "remove" });
      store.removeProject(project.id);
      return { ...projectRecordOf(project), deletedAt: new Date().toISOString() };
    }
  }
}
