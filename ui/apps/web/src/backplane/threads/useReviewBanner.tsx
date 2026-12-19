import { useGT } from "gt-react";
import { EyeIcon } from "lucide-react";
import { useState } from "react";

import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { liveHub } from "@t3tools/backplane/connection";
import type { ThreadReview } from "@t3tools/backplane/threadPanels";
import { showRefusal } from "./failed";
import { useThreadPanel } from "./useThreadPanel";

/** Over the composer while a thread may only read: why, and the way to let it edit. */
export function useReviewBanner(thread: string | null): ReadonlyArray<ComposerBannerStackItem> {
  const gt = useGT();
  const { value, refresh } = useThreadPanel<ThreadReview>("thread.review", thread);
  const [busy, setBusy] = useState(false);
  const review = value?.review;
  if (!review || thread === null) return [];
  const press = () => {
    const hub = liveHub();
    if (!hub) return;
    setBusy(true);
    void hub
      .call("thread.review", { thread, on: String(review.value) === "true" })
      .then(refresh, showRefusal(gt`Review mode did not change`))
      .finally(() => setBusy(false));
  };
  return [
    {
      id: "review-mode",
      variant: "default",
      icon: <EyeIcon />,
      title: review.text,
      actions: (
        <Button size="xs" variant="ghost" title={review.tip} disabled={busy} onClick={press}>
          {review.button}
        </Button>
      ),
    },
  ];
}
