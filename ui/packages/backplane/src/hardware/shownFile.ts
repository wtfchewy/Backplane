/**
 * Which of a project's boards, which sheet of its schematic and which mechanical part a thread has on show. The board, its
 * schematic, its 3D model and the panels about it all follow the one choice.
 */
export type FileKind = "board" | "sheet" | "mech";

/** A board of a project with two or more, as the hub lists it (`viewer.files`). */
export interface BoardRow {
  readonly label: string;
  readonly value: string;
  readonly default: boolean;
  /** The files its pages watch; "" for the project's own board, whose pages follow the project. */
  readonly pcb: string;
  readonly sch: string;
  /** What the panels beside this board are about. */
  readonly project: string;
}

/** `path` as it reads from the project's folder; a path outside it stays whole. */
export function fileIn(root: string, path: string): string {
  const folder = root.replace(/[\\/]+$/u, "");
  const under =
    folder !== "" && path.startsWith(folder) && /^[\\/]/u.test(path.slice(folder.length));
  return (under ? path.slice(folder.length + 1) : path).replaceAll("\\", "/");
}

const chosen = new Map<string, string>();
const listeners = new Set<(thread: string, kind: FileKind) => void>();
const keyOf = (thread: string, kind: FileKind) => `${kind}\n${thread}`;

/** The file someone picked, or "" for the project's own. */
export const shownFile = (thread: string, kind: FileKind): string =>
  chosen.get(keyOf(thread, kind)) ?? "";

export function showFile(thread: string, kind: FileKind, file: string): void {
  if (shownFile(thread, kind) === file) return;
  // A sheet belongs to the board it was picked for.
  if (kind === "board") chosen.delete(keyOf(thread, "sheet"));
  chosen.set(keyOf(thread, kind), file);
  for (const listener of listeners) listener(thread, kind);
}

export function onShownFile(listener: (thread: string, kind: FileKind) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The board on show: the picked one while the project still has it, else the project's own. */
export const boardOn = (boards: ReadonlyArray<BoardRow>, picked: string): BoardRow | undefined =>
  boards.find((board) => board.value === picked) ?? boards.find((board) => board.default);
