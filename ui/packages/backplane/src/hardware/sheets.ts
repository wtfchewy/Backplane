/** The sheets of a schematic, as the hub lists them (its `sheets` frame). */
export interface Sheet {
  /** How far under the top sheet, which is 0. */
  readonly depth: number;
  readonly name: string;
  readonly file: string;
}

/** A sheet symbol drawn on another sheet: its corners in millimetres, and the sheet it opens. */
export interface SheetSymbol {
  readonly on: string;
  readonly box: readonly [number, number, number, number];
  readonly file: string;
}

export interface SheetTree {
  readonly sheets: ReadonlyArray<Sheet>;
  readonly symbols: ReadonlyArray<SheetSymbol>;
}

export const NO_SHEETS: SheetTree = { sheets: [], symbols: [] };

const fileName = (path: string) => (path.split(/[\\/]/u).at(-1) ?? path).replace(/\.[^.]+$/u, "");

/**
 * `rows` has a line per sheet (depth, loop, name, file), each above the ones it holds. `boxes` has
 * a line per file: its path, then its sheet symbols' corners in the order of the sheets they open.
 */
export function sheetTreeOf(rows: string, boxes: string): SheetTree {
  const sheets = rows.split("\n").flatMap((line) => {
    const [depth, , name, file] = line.split("\t");
    return file
      ? [
          {
            depth: Number(depth),
            name: depth === "0" ? fileName(file) : name || fileName(file),
            file,
          },
        ]
      : [];
  });
  const symbols = boxes.split("\n").flatMap((line) => {
    const [on = "", ...corners] = line.split("\t");
    const holder = sheets.findIndex(({ file }) => file === on);
    if (holder === -1) return [];
    const after = sheets.slice(holder + 1);
    const end = after.findIndex(({ depth }) => depth <= sheets[holder]!.depth);
    const held = (end === -1 ? after : after.slice(0, end)).filter(
      ({ depth }) => depth === sheets[holder]!.depth + 1,
    );
    return corners.flatMap((corner, index) => {
      const [x0, y0, x1, y1] = corner.split(" ").map(Number);
      const sheet = held[index];
      if (!sheet || [x0, y0, x1, y1].some((value) => !Number.isFinite(value))) return [];
      return [{ on, box: [x0!, y0!, x1!, y1!] as const, file: sheet.file }];
    });
  });
  return { sheets, symbols };
}

/** The sheet on show: the picked one, else the top one. */
export const sheetOn = (sheets: ReadonlyArray<Sheet>, picked: string): Sheet | undefined =>
  picked === ""
    ? sheets[0]
    : sheets.find(({ file }) => file === picked || file.endsWith(`/${picked}`));

/** The sheet a point of the sheet on show opens. */
export const sheetAt = (
  tree: SheetTree,
  on: string,
  [x, y]: readonly [number, number],
): string | undefined =>
  tree.symbols.find(
    ({ on: holder, box }) =>
      holder === on && x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3],
  )?.file;
