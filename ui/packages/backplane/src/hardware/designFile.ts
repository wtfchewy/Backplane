/** Which view a KiCad or mechanical file opens in, when the project has it on its list. */
import type { HubConnection } from "../hub.ts";
import { showFile, type BoardRow } from "./shownFile.ts";
import type { Drawing } from "../views.ts";

const SCHEMATIC = /\.(kicad_sch|schdoc)$/iu;
const BOARD = /\.(kicad_pcb|pcbdoc)$/iu;
const DESIGN_FILE = /\.(kicad_pcb|kicad_sch|pcbdoc|schdoc|step|stp|stl|3mf|fcstd)$/iu;

export const isDesignFile = (path: string): boolean => DESIGN_FILE.test(path);

const stemOf = (path: string) => path.replace(/\.[^./]+$/u, "");

/** `path` may be absolute, or start further up than the list's own paths do. */
const names = (path: string, listed: string) => path === listed || path.endsWith(`/${listed}`);

/** The longest match: `psu/main` is not the board `main` when both are listed. */
export const listedAs = (path: string, listed: ReadonlyArray<string>): string | undefined =>
  listed
    .filter((entry) => names(path, entry))
    .toSorted((a, b) => b.length - a.length)
    .at(0);

/** The board whose folder holds `path`, the closest one: a sheet is kept beside its board. */
export function boardOver(path: string, boards: ReadonlyArray<BoardRow>): BoardRow | undefined {
  const folderOf = (file: string) => file.slice(0, file.lastIndexOf("/") + 1);
  return boards
    .filter(({ value }) => `/${path}`.includes(`/${folderOf(value)}`))
    .toSorted((a, b) => folderOf(b.value).length - folderOf(a.value).length)
    .at(0);
}

/** Puts the file on show for `thread` and says which view draws it; null when none does. */
export async function showDesignFile(
  hub: HubConnection | undefined,
  thread: string,
  path: string,
): Promise<Drawing | null> {
  if (!hub || !isDesignFile(path)) return null;
  const schematic = SCHEMATIC.test(path);
  if (schematic || BOARD.test(path)) {
    const {
      boards = [],
      pcb = "",
      sch = "",
    } = await hub.call<{
      readonly boards?: ReadonlyArray<BoardRow>;
      readonly pcb?: string;
      readonly sch?: string;
    }>("viewer.files", { thread });
    const stem = listedAs(
      stemOf(path),
      boards.map(({ value }) => stemOf(value)),
    );
    const board = boards.find(({ value }) => stemOf(value) === stem);
    if (board) {
      showFile(thread, "board", board.value);
      if (schematic) showFile(thread, "sheet", "");
      return schematic ? "schematic" : "board";
    }
    // The hub lists the boards of a project with two or more only.
    const own = schematic ? sch : pcb;
    if (own !== "" && names(own, path)) {
      if (schematic) showFile(thread, "sheet", "");
      return schematic ? "schematic" : "board";
    }
    if (!schematic || sch === "") return null;
    const holder = boardOver(path, boards);
    if (holder) showFile(thread, "board", holder.value);
    showFile(thread, "sheet", path);
    return "schematic";
  }
  const { catalog } = await hub.call<{
    readonly catalog?: { readonly parts?: ReadonlyArray<{ readonly value: string }> } | null;
  }>("mech.list", { thread, path: "" });
  const part = listedAs(
    path,
    (catalog?.parts ?? []).map(({ value }) => value),
  );
  if (part === undefined) return null;
  showFile(thread, "mech", part);
  return "mech";
}
