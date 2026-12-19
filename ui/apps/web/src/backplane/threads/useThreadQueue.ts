import { useGT } from "gt-react";
import { useState } from "react";

import { liveHub } from "@t3tools/backplane/connection";
import {
  pressQueue,
  type QueueButton,
  type QueueRow,
  type ThreadQueue,
} from "@t3tools/backplane/threadPanels";
import { showRefusal } from "./failed";
import { useThreadPanel } from "./useThreadPanel";

const NONE: ReadonlyArray<QueueRow> = [];

/**
 * What waits for the agent in a thread: context handed over, what a Stop left held, and messages
 * on their way to another machine. The hub names each row's buttons.
 */
export function useThreadQueue(
  thread: string | null,
  onEdit: (text: string) => void,
): {
  readonly rows: ReadonlyArray<QueueRow>;
  readonly more: string;
  readonly busy: boolean;
  readonly press: (button: QueueButton) => void;
} {
  const gt = useGT();
  const { value, refresh } = useThreadPanel<ThreadQueue>("thread.queue", thread);
  const [busy, setBusy] = useState(false);
  const press = (button: QueueButton) => {
    const hub = liveHub();
    if (!hub || thread === null || busy) return;
    setBusy(true);
    void pressQueue(hub, thread, button)
      .then(
        (text) => {
          if (text) onEdit(text);
          refresh();
        },
        showRefusal(gt`The queue did not change`),
      )
      .finally(() => setBusy(false));
  };
  return { rows: value?.rows ?? NONE, more: value?.more ?? "", busy, press };
}
