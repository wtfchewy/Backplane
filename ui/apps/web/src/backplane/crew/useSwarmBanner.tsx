import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { PauseIcon } from "lucide-react";
import { useState } from "react";

import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { liveHub } from "@t3tools/backplane/connection";
import { showRefusal } from "../threads/failed";
import { actOnSwarm } from "@t3tools/backplane/swarm";
import { useSwarmBoard } from "./useSwarmBoard";

/** Over a swarm's composer: what it needs of the person, with the hub's own ways to settle it. */
export function useSwarmBanner(
  environmentId: EnvironmentId | undefined,
  thread: string | null,
): ReadonlyArray<ComposerBannerStackItem> {
  const gt = useGT();
  const navigate = useNavigate();
  const { board, read } = useSwarmBoard(thread);
  const [busy, setBusy] = useState(false);
  const need = board?.room.need;
  if (!board || !need || environmentId === undefined) return [];
  const show = (id: string) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId, threadId: ThreadId.make(id) },
    });
  const press = (action: string, member: string) => {
    if (action === "open") return show(member);
    const hub = liveHub();
    if (!hub) return;
    setBusy(true);
    void actOnSwarm(hub, board.room.id, action, member ? { thread: member } : {})
      .then(
        ({ open }) => {
          read();
          // The sign-in runs in a terminal on the member's thread, or is an account's own.
          if (open?.startsWith("thread:")) show(open.slice("thread:".length));
          else if (open?.startsWith("account:")) void navigate({ to: "/settings/accounts" });
        },
        showRefusal(gt`Could not do this`),
      )
      .finally(() => setBusy(false));
  };
  return [
    {
      id: "swarm-need",
      variant: "warning",
      icon: <PauseIcon />,
      title: need.line,
      // "Read board" is where this is shown.
      actions: need.actions
        .filter(({ act }) => act !== "board")
        .map((button, index) => (
          <Button
            key={`${button.act}:${button.thread}`}
            size="xs"
            variant={index === 0 ? "default" : "ghost"}
            disabled={busy}
            onClick={() => press(button.act, button.thread)}
          >
            {button.label}
          </Button>
        )),
    },
  ];
}
