import { useGT } from "gt-react";
import { BellIcon } from "lucide-react";
import { useCallback, useSyncExternalStore } from "react";

import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { liveHubStore } from "@t3tools/backplane/connection";
import { useLiveHub } from "../viewers/useHardwareViews";
import { showRefusal } from "./failed";

/** Over a bot's composer once several updates wait to be read. A single one has its own button. */
export function useNewsBanner(thread: string | null): ReadonlyArray<ComposerBannerStackItem> {
  const gt = useGT();
  const hub = useLiveHub();
  const subscribe = useCallback(
    (changed: () => void) => hub?.onPush(changed) ?? (() => undefined),
    [hub],
  );
  const read = () =>
    thread === null ? 0 : (liveHubStore()?.openThread(thread)?.unreadNews() ?? 0);
  const unread = useSyncExternalStore(subscribe, read);
  if (unread < 2) return [];
  return [
    {
      id: "news-unread",
      variant: "info",
      icon: <BellIcon />,
      title: gt`${{ count: unread }} unread updates`,
      actions: (
        <Button
          size="xs"
          variant="ghost"
          onClick={() =>
            void hub?.call("push.ack_all", { thread }).catch(showRefusal(gt`Could not mark these`))
          }
        >
          {gt`Mark all read`}
        </Button>
      ),
    },
  ];
}
