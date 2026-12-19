import type { ScopedThreadRef } from "@t3tools/contracts";

import { changePanelsQuietly, useRightPanelStore } from "~/rightPanelStore";
import { shownDrawingOf, takeShow } from "@t3tools/backplane/hardware/agentShow";
import { answerShow, refuseShow, type Show } from "@t3tools/backplane/hardware/shownDrawing";
import type { HubConnection } from "@t3tools/backplane/hub";

/** Opens what the agent asked for beside the thread's chat. The person may be writing: focus stays. */
export async function openShow(hub: HubConnection, ref: ScopedThreadRef, show: Show) {
  const panels = useRightPanelStore.getState();
  const drawing = shownDrawingOf(show);
  if (drawing) {
    if (!(await takeShow(hub, show, drawing))) return;
    return changePanelsQuietly(() => panels.openHardware(ref, drawing));
  }
  if (show.view === "browser") return changePanelsQuietly(() => panels.open(ref, "preview"));
  if (show.view === "diff") return changePanelsQuietly(() => panels.open(ref, "diff"));
  if (show.view === "review") return changePanelsQuietly(() => panels.openHardware(ref, "checks"));
  let path = ".";
  if (show.path !== "") {
    const found = await hub
      .call<{ readonly kind: string; readonly path?: string; readonly note?: string }>(
        "link.resolve",
        { url: show.path, thread: show.thread },
      )
      .catch(() => null);
    if (found?.kind !== "file" || !found.path) {
      return refuseShow(hub, show, found?.note || "That file was not found.");
    }
    path = found.path;
  }
  changePanelsQuietly(() => panels.openFile(ref, path));
  answerShow(hub, show, {
    open: show.path === "" || show.view === "files" ? "files" : "text",
    file: show.path === "" ? "" : `path=${encodeURIComponent(show.path)}`,
    dir: show.path,
  });
}
