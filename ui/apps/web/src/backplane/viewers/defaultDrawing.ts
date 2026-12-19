/** The drawing a thread opens with: hardware work starts from the board, not from an empty panel. */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect } from "react";

import { changePanelsQuietly, useRightPanelStore } from "~/rightPanelStore";
import { markDrawingShown } from "@t3tools/backplane/storage";
import { isDrawing, type Drawing, type HardwareView } from "@t3tools/backplane/views";

export const firstDrawing = (views: ReadonlyArray<HardwareView>): Drawing | null =>
  views.find(isDrawing) ?? null;

/** Opens the drawing the first time a thread is looked at; a panel someone arranged or closed stays so. */
export function openFirstDrawing(ref: ScopedThreadRef, views: ReadonlyArray<HardwareView>): void {
  const drawing = firstDrawing(views);
  const key = scopedThreadKey(ref);
  if (drawing === null || !markDrawingShown(key)) return;
  const panels = useRightPanelStore.getState();
  if (panels.byThreadKey[key] !== undefined) return;
  changePanelsQuietly(() => panels.openHardware(ref, drawing));
}

/** `ref` is null where no drawing may open by itself, such as a narrow window. */
export function useFirstDrawing(
  ref: ScopedThreadRef | null,
  views: ReadonlyArray<HardwareView>,
): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the board once the hub has said what the project holds
  useEffect(() => {
    if (ref) openFirstDrawing(ref, views);
  }, [ref, views]);
}
