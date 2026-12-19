import type { DesktopPreviewBridge } from "@t3tools/contracts";

/** Pages this window draws itself. Backplane has none: the hub runs the browser and streams it. */
export const previewBridge: DesktopPreviewBridge | null = null as DesktopPreviewBridge | null;
