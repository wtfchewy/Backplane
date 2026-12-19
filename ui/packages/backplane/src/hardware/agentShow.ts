/**
 * An agent's `viewer_show`: the page it wants on show, and the answer it waits for once that page
 * has drawn. The hub pushes `show` to the client that has the thread open.
 */
import type { HubConnection, HubPush } from "../hub.ts";
import type { Drawing } from "../views.ts";
import { showDesignFile } from "./designFile.ts";
import { askShow, refuseShow, type Show } from "./shownDrawing.ts";

const DRAWN: Readonly<Record<string, Drawing>> = {
  board: "board",
  split: "board",
  schematic: "schematic",
  "3d": "3d",
  mech: "mech",
  gerbers: "gerbers",
};

const wordOf = (value: unknown) => (typeof value === "string" ? value : "");

export const showOf = (push: HubPush): Show | null =>
  push.k === "show" && typeof push.thread === "string" && typeof push.view === "string"
    ? {
        thread: push.thread,
        view: push.view,
        kind: wordOf(push.kind),
        path: wordOf(push.path),
        token: wordOf(push.token),
      }
    : null;

/** The drawing a show is of; undefined when it is of something else, such as a file. */
export const shownDrawingOf = (show: Show): Drawing | undefined => DRAWN[show.view];

/** Puts the show's file on show, for `drawing` to answer once it has drawn. False refuses the show. */
export async function takeShow(hub: HubConnection, show: Show, drawing: Drawing): Promise<boolean> {
  if (show.path !== "" && drawing !== "gerbers") {
    const found = await showDesignFile(hub, show.thread, show.path).catch(() => null);
    if (found === null) {
      refuseShow(hub, show, "That file is not in this project's views.");
      return false;
    }
  }
  askShow(hub, { ...show, view: drawing });
  return true;
}
