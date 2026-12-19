/**
 * Why the hub sent no drawing. It answers in fixed English sentences and in two codes
 * (`@bp.file-unread`, `@bp.file-missing:<name>`), which are never shown as they come.
 */
import type { Drawing } from "../views.ts";

export type NoDrawing =
  /** The project has none of this yet, which an agent can change. */
  | { readonly kind: "none"; readonly view: Drawing; readonly text: string }
  | { readonly kind: "missing"; readonly file: string }
  | { readonly kind: "unread" }
  | { readonly kind: "failed"; readonly text: string };

const MISSING = "@bp.file-missing:";
const NOTHING_YET =
  /^No (board|schematic|3D model|Gerber files|mechanical parts|Gerbers)\b|against\.$/i;
/** The hub's answer for a machine it does not draw this view from. */
const NOT_FROM_THERE = /another machine/i;

export function noDrawing(view: Drawing, why: string): NoDrawing {
  if (why === "@bp.file-unread") return { kind: "unread" };
  if (why.startsWith(MISSING)) return { kind: "missing", file: why.slice(MISSING.length) };
  if (why === "" || NOTHING_YET.test(why) || NOT_FROM_THERE.test(why)) {
    return { kind: "none", view, text: why };
  }
  return { kind: "failed", text: why };
}

/** The reason for an agent, which waits for its view to be shown. */
export function saidOf(reason: NoDrawing): string {
  switch (reason.kind) {
    case "missing":
      return `${reason.file} is not there: it was moved or deleted.`;
    case "unread":
      return "This version of the file could not be read.";
    case "none":
      return reason.text || "This project has nothing to show in this view yet.";
    case "failed":
      return reason.text;
  }
}
