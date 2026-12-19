/** A design panel in a thread's right panel, with what its buttons do to the rest of the thread. */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";

import { newMessageId } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";

import { sendMessage } from "@t3tools/backplane/commands";
import { liveHubStore } from "@t3tools/backplane/connection";
import { showRefusal } from "../threads/failed";
import { askSpotlight } from "@t3tools/backplane/hardware/spotlight";
import type { DesignPanelId } from "@t3tools/backplane/views";
import { DesignPanel } from "./DesignPanel";
import type { DesignActions } from "./parts";

export function DesignPanelSurface(props: {
  readonly panel: DesignPanelId;
  readonly thread: string;
  readonly threadRef: ScopedThreadRef;
  /** False for a thread with no message yet, whose agent cannot be told anything. */
  readonly started: boolean;
  readonly onDraftText: (text: string) => void;
}) {
  const gt = useGT();
  const { thread, threadRef } = props;
  const open = useRightPanelStore((store) => store.openHardware);
  const openFile = useRightPanelStore((store) => store.openFile);
  const act: DesignActions = {
    show: (view, refs, box = null) => {
      askSpotlight({ thread, view, refs, box });
      open(threadRef, view);
    },
    openPanel: (panel) => open(threadRef, panel),
    openFile: (path) => openFile(threadRef, path),
    draft: props.onDraftText,
    tellAgent: (text) => {
      const store = liveHubStore();
      if (!props.started || !store) return props.onDraftText(text);
      void sendMessage(store, thread, { id: newMessageId(), text }).catch(
        showRefusal(gt`Could not send this`),
      );
    },
  };
  return <DesignPanel key={thread} panel={props.panel} thread={thread} act={act} />;
}
