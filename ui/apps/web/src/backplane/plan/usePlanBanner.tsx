import { useGT } from "gt-react";
import { ListChecksIcon } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";

import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";

import { liveHubStore } from "@t3tools/backplane/connection";
import { showRefusal } from "../threads/failed";
import { useLiveHub } from "../viewers/useHardwareViews";
import { watchPlans } from "@t3tools/backplane/plan";

/** The plan a thread waits on: the ask that carries it, "" for none. */
const waitingPlan = (thread: string | null): string =>
  (thread !== null && liveHubStore()?.openThread(thread)?.openPlan()) || "";

/** Over the composer while a proposed plan waits: build it, change it or drop it. */
export function usePlanBanner(thread: string | null): ReadonlyArray<ComposerBannerStackItem> {
  const gt = useGT();
  const hub = useLiveHub();
  const watch = useCallback(
    (changed: () => void) => {
      const offs = [watchPlans(changed), hub?.onPush(changed)];
      return () => {
        for (const off of offs) off?.();
      };
    },
    [hub],
  );
  const ask = useSyncExternalStore(watch, () => waitingPlan(thread));
  const [revising, setRevising] = useState("");
  const [busy, setBusy] = useState(false);
  if (ask === "") return [];
  const answer = (word: string) => {
    setBusy(true);
    void hub
      ?.call("ask.answer", { ask, answer: word })
      .then(() => setRevising(""), showRefusal(gt`The plan was not answered`))
      .finally(() => setBusy(false));
  };
  return [
    {
      id: `plan-${ask}`,
      variant: "info",
      icon: <ListChecksIcon />,
      title: gt`Proposed plan ready for review`,
      actions: (
        <>
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => answer("dismiss")}>
            {gt`Dismiss`}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            aria-expanded={revising === ask}
            onClick={() => setRevising(revising === ask ? "" : ask)}
          >
            {gt`Revise`}
          </Button>
          <Button size="xs" disabled={busy} onClick={() => answer("implement")}>
            {gt`Implement`}
          </Button>
        </>
      ),
      ...(revising === ask
        ? {
            children: (
              <Revision
                busy={busy}
                onCancel={() => setRevising("")}
                onSend={(text) => answer(`revise:${text}`)}
              />
            ),
          }
        : {}),
    },
  ];
}

function Revision({
  busy,
  onCancel,
  onSend,
}: {
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onSend: (text: string) => void;
}) {
  const gt = useGT();
  const [text, setText] = useState("");
  const words = text.trim();
  const send = () => {
    if (words !== "" && !busy) onSend(words);
  };
  return (
    <div className="flex items-end gap-2 pt-1">
      <Textarea
        autoFocus
        rows={2}
        aria-label={gt`What to change in the plan`}
        placeholder={gt`What should change?`}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          // The composer around it is a form of its own.
          event.preventDefault();
          send();
        }}
      />
      <Button size="sm" disabled={busy || words === ""} onClick={send}>
        {gt`Send`}
      </Button>
    </div>
  );
}
