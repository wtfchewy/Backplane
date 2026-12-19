/** Says in the sidebar when the assistant cannot be reached, is moving, or did not move. */
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { CloudOffIcon, TruckIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { SidebarMenuButton, SidebarMenuItem } from "~/components/ui/sidebar";
import { cn } from "~/lib/utils";

import type { HubPresence } from "@t3tools/backplane/hub";
import { useHubConnection } from "../settings/useHubSettings";
import { showRefusal } from "../threads/failed";
import { valuesOf } from "./lines";

type GT = ReturnType<typeof useGT>;

/** Null for a state this version has no words for, and for an assistant that is simply there. */
export function presenceWords(presence: HubPresence, gt: GT): string | null {
  const { get, has } = valuesOf(presence.args);
  const key = presence.label_key.replace(/^presence\./, "");
  const [bot, home, to, pct, n, time, provider] = [
    get("bot"),
    get("home"),
    get("to"),
    get("pct"),
    get("n"),
    get("time"),
    get("provider"),
  ];
  if (key.startsWith("move.failed")) return failedWords(key, { bot, to, provider }, gt);
  if (key === "restarting") return gt`${{ home }} is restarting. ${{ bot }} will be back shortly.`;
  if (key === "moving.undoing")
    return gt`The move to ${{ to }} did not finish. Putting ${{ bot }} back on ${{ home }}.`;
  if (key.startsWith("moving")) {
    if (!has("to"))
      return has("pct") ? gt`Moving ${{ bot }} (${{ pct }}%)` : gt`Moving ${{ bot }}…`;
    return has("pct")
      ? gt`Moving ${{ bot }} to ${{ to }} (${{ pct }}%)`
      : gt`Moving ${{ bot }} to ${{ to }}…`;
  }
  if (key.startsWith("asleep") || key.startsWith("unreachable")) {
    const gone = has("time")
      ? gt`${{ bot }} cannot be reached. ${{ home }} has not answered since ${{ time }}.`
      : gt`${{ bot }} cannot be reached. ${{ home }} does not answer.`;
    return has("n") ? `${gone} ${gt`Waiting to be sent: ${{ n }}.`}` : gone;
  }
  return null;
}

function failedWords(
  key: string,
  { bot, to, provider }: Readonly<Record<"bot" | "to" | "provider", string>>,
  gt: GT,
): string {
  switch (key.slice("move.failed.".length)) {
    case "target.away":
      return gt`${{ bot }} did not move: ${{ to }} does not answer. Check that it is on and connected, then try again.`;
    case "target.probation":
      return gt`${{ bot }} did not move: ${{ to }} has just been updated and is still being checked. Try again in a few minutes.`;
    case "log.too.old":
    case "capabilities.missing":
      return gt`${{ bot }} did not move: ${{ to }} runs an older version of Backplane. Update it, then try again.`;
    case "proto.incompatible":
      return gt`${{ bot }} did not move: ${{ to }} needs a newer version of Backplane. Update it, then try again.`;
    case "disk.full":
      return gt`${{ bot }} did not move: ${{ to }} is short of disk space.`;
    case "low.memory":
      return gt`${{ bot }} did not move: ${{ to }} is short of memory.`;
    case "provider.missing":
      return gt`${{ bot }} did not move: ${{ provider }} is not signed in on ${{ to }}.`;
    case "already.moving":
      return gt`${{ bot }} did not move: another move is still running.`;
    case "unsafe.path":
      return gt`${{ bot }} did not move: one of its files could not be copied safely. Nothing was changed.`;
    case "restarted.during.move":
      return gt`${{ bot }} did not move: this computer restarted during the move. Nothing was lost.`;
    case "transfer.failed":
      return gt`${{ bot }} did not move: the copy to ${{ to }} did not finish. Nothing was lost.`;
    case "not.paired":
      return gt`${{ bot }} did not move: ${{ to }} is not securely linked to this computer. Pair them again in Settings, Machines.`;
    case "enterprise.sync.failed":
      return gt`${{ bot }} did not move: your Enterprise session could not be sent to ${{ to }}.`;
    case "callback.unreachable":
      return gt`${{ bot }} did not move: ${{ to }} could not reach this computer back.`;
    default:
      return gt`${{ bot }} did not move.`;
  }
}

export function PresenceLine() {
  const gt = useGT();
  const hub = useHubConnection();
  const navigate = useNavigate();
  const [presence, setPresence] = useState<HubPresence | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the line comes with the connection and changes by a push
  useEffect(() => {
    setPresence(null);
    if (!hub) return;
    void hub.hello.then(
      (hello) => setPresence(hello.presence ?? null),
      () => undefined,
    );
    return hub.onPush((push) => {
      if (push.k === "presence") setPresence((push.presence as HubPresence | null) ?? null);
    });
  }, [hub]);
  const words = presence?.attention ? presenceWords(presence, gt) : null;
  if (!hub || presence === null || words === null) return null;
  const canDismiss = presence.allowed_actions.some(({ id }) => id === "dismiss");
  const dismiss = () => {
    const done = hub.pairedBrowser
      ? hub.call("home.move.dismiss")
      : hub
          .call<{ readonly presence: HubPresence | null }>("presence.act", {
            id: "dismiss",
            revision: presence.revision,
          })
          .then((next) => setPresence(next.presence));
    done.catch(showRefusal(gt`This notice stays`));
  };
  const Icon = presence.state === "moving" ? TruckIcon : CloudOffIcon;
  return (
    <SidebarMenuItem className="flex items-start">
      <SidebarMenuButton
        size="sm"
        className={cn(
          "h-auto min-w-0 flex-1 items-start whitespace-normal py-1.5 text-muted-foreground",
          presence.tone === "bad" && "text-warning-foreground",
        )}
        onClick={() => void navigate({ to: "/settings/machines" })}
      >
        <Icon />
        <span className="text-pretty text-xs whitespace-normal!">{words}</span>
      </SidebarMenuButton>
      {canDismiss ? (
        <Button variant="ghost-muted" size="icon-xs" aria-label={gt`Dismiss`} onClick={dismiss}>
          <XIcon />
        </Button>
      ) : null}
    </SidebarMenuItem>
  );
}
