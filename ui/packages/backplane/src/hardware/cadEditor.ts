/**
 * SolidCraft in a frame: the hub serves the editor at `/solidcraft-web/`, and the two talk with
 * `bp:solidcraft:*` messages. The frame reads and saves the part through the hub itself.
 */

const EDITABLE = /[^/]\.(?:sc|solidcraft|step|stp|stl|3mf|iges|igs|obj|glb)$/i;

/** Whether SolidCraft can open and save this file. */
export const isCadFile = (path: string): boolean => EDITABLE.test(path.trim());

export interface CadEditorStatus {
  readonly installed: boolean;
  readonly version: string;
  /** The download, in bytes. */
  readonly size: number;
  readonly from: string;
  readonly folder: string;
  readonly installing: boolean;
  /** A hub on a copy of a project opens parts but saves none. */
  readonly copy?: boolean;
  readonly install?: {
    readonly state: string;
    readonly note: string;
    readonly done: number;
    readonly total: number;
  };
}

/** A file a design links: the name the design uses, and where that file is in the project. */
export type CadLink = readonly [written: string, file: string];

interface LinkRow {
  readonly written?: string;
  readonly file?: string;
  readonly state?: string;
}

/** The links the editor can follow: a plain name, for a file that is there. */
export function cadLinks(rows: ReadonlyArray<LinkRow> | undefined): ReadonlyArray<CadLink> {
  return (rows ?? []).flatMap(({ written = "", file = "", state }) =>
    state === "missing" || written === "" || file === "" || /[\\/]/.test(written)
      ? []
      : [[written, file] as const],
  );
}

const MAX_LINKS = 200;

export function cadEditorUrl({
  thread,
  path,
  light,
  readOnly,
  links,
}: {
  readonly thread: string;
  readonly path: string;
  readonly light: boolean;
  readonly readOnly: boolean;
  readonly links: ReadonlyArray<CadLink>;
}): string {
  const query = new URLSearchParams({ thread, path, theme: light ? "light" : "dark" });
  if (readOnly) query.set("readonly", "1");
  if (links.length > 0) query.set("links", JSON.stringify(links.slice(0, MAX_LINKS)));
  return `/solidcraft-web/?${query}`;
}

export type CadEditorEvent =
  /** `percent` is null until the size of what is loading is known. */
  | { readonly kind: "loading"; readonly percent: number | null }
  | { readonly kind: "ready" }
  | { readonly kind: "saving" }
  | { readonly kind: "saved" }
  | { readonly kind: "failed"; readonly saving: boolean; readonly text: string };

/** What a message from the frame means; null for one that changes nothing here. */
export function cadEditorEvent(data: unknown): CadEditorEvent | null {
  if (data === null || typeof data !== "object") return null;
  const { type, stage, done, total, op, error } = data as Record<string, unknown>;
  switch (type) {
    case "bp:solidcraft:stage": {
      const sized = stage === "wasm" && typeof done === "number" && typeof total === "number";
      return {
        kind: "loading",
        percent: sized && total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null,
      };
    }
    case "bp:solidcraft:ready":
      return { kind: "ready" };
    case "bp:solidcraft:saving":
      return { kind: "saving" };
    case "bp:solidcraft:saved":
      return { kind: "saved" };
    case "bp:solidcraft:error":
      return {
        kind: "failed",
        saving: op === "save",
        text: typeof error === "string" ? error : "",
      };
    default:
      return null;
  }
}
