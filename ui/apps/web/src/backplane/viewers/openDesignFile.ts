/** Opens a design file beside its thread as a drawing, marked with what changed since the thread began. */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";

import { toastManager } from "~/components/ui/toast";
import { useRightPanelStore } from "~/rightPanelStore";
import { liveHub } from "@t3tools/backplane/connection";
import { showRefusal } from "../threads/failed";
import { compareWith, designVersions, versionBefore } from "@t3tools/backplane/hardware/comparison";
import { showDesignFile } from "@t3tools/backplane/hardware/designFile";

/** False when the project has no view that draws the file. */
export async function openDesignChange(ref: ScopedThreadRef, path: string): Promise<boolean> {
  const hub = liveHub();
  const view = hub ? await showDesignFile(hub, ref.threadId, path) : null;
  if (!hub || !view) return false;
  if (view === "board" || view === "schematic") {
    const versions = await designVersions(hub, ref.threadId).catch(() => []);
    compareWith(ref.threadId, view, versionBefore(versions));
  }
  useRightPanelStore.getState().openHardware(ref, view);
  return true;
}

/** `openDesignChange`, which also says why nothing opened. */
export function useOpenDesignChange(ref: ScopedThreadRef): (path: string) => Promise<void> {
  const gt = useGT();
  return (path) =>
    openDesignChange(ref, path).then(
      (shown) => {
        if (!shown) {
          toastManager.add({
            type: "warning",
            title: gt`This file is not one of the project's drawings`,
          });
        }
      },
      showRefusal(gt`Could not open the drawing`),
    );
}
