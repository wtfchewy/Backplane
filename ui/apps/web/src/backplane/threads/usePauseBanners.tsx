import { useGT } from "gt-react";
import { PauseIcon } from "lucide-react";
import { useState } from "react";

import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { liveHub } from "@t3tools/backplane/connection";
import {
  ONE_ENTRY,
  PAUSE_AREAS,
  type PauseArea,
  type PauseButton,
  pressPause,
  type ThreadPauses,
} from "@t3tools/backplane/threadPanels";
import { showRefusal } from "./failed";
import { useThreadPanel } from "./useThreadPanel";

/** Over the composer while a spending or usage limit holds the thread: why, and how to go on. */
export function usePauseBanners(thread: string | null): ReadonlyArray<ComposerBannerStackItem> {
  const gt = useGT();
  const { value, refresh } = useThreadPanel<ThreadPauses>("thread.entries", thread, ONE_ENTRY);
  const [busy, setBusy] = useState(false);
  if (thread === null) return [];
  const press = (area: PauseArea, button: PauseButton) => {
    const hub = liveHub();
    if (!hub) return;
    setBusy(true);
    void pressPause(hub, thread, area, button)
      .then(refresh, showRefusal(gt`The limit did not change`))
      .finally(() => setBusy(false));
  };
  return PAUSE_AREAS.flatMap((area) => {
    const pause = value?.[area];
    return pause
      ? [
          {
            id: `pause-${area}`,
            variant: "warning" as const,
            icon: <PauseIcon />,
            title: pause.head,
            description: pause.text,
            actions: pause.buttons.map((button) => (
              <Button
                key={button.action}
                size="xs"
                variant={button.primary ? "default" : "ghost"}
                disabled={busy}
                onClick={() => press(area, button)}
              >
                {button.label}
              </Button>
            )),
          },
        ]
      : [];
  });
}
