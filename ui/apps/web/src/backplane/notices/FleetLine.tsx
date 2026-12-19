/** Says in the sidebar that a linked machine is behind, restarting or refusing an update. */
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { MonitorSmartphoneIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { SidebarMenuButton, SidebarMenuItem } from "~/components/ui/sidebar";
import { cn } from "~/lib/utils";

import { useHubConnection } from "../settings/useHubSettings";
import type { HubFleet } from "@t3tools/backplane/hub";
import { valuesOf } from "./lines";

function useFleetWords(fleet: HubFleet | null): string | null {
  const gt = useGT();
  if (fleet === null || fleet.calm === true) return null;
  const { get, has } = valuesOf(fleet.args);
  const [current, total, version, next, machine, until, min] = [
    get("current"),
    get("total"),
    get("version"),
    get("next"),
    get("machine"),
    get("until"),
    get("min"),
  ];
  const own = get("this");
  switch (fleet.label_key) {
    case "fleet.rolling":
      return has("current", "total", "version", "next")
        ? gt`${{ current }} of ${{ total }} machines are on ${{ version }}. ${{ next }} is older.`
        : null;
    case "fleet.draining":
      return has("machine") ? gt`${{ machine }} is restarting` : null;
    case "fleet.away.behind":
      return has("machine", "version")
        ? gt`${{ machine }} is off and still on ${{ version }}`
        : null;
    case "fleet.probation":
      return has("until") ? gt`Checking this computer's update until ${{ until }}` : null;
    case "fleet.soak":
      return has("until") ? gt`The update goes on after ${{ until }}` : null;
    case "fleet.standby.lagging":
      return has("machine") ? gt`The update waits for ${{ machine }}` : null;
    case "fleet.refused.log.too.new":
      return has("this", "min")
        ? gt`This computer cannot go back to ${{ own }}. It needs ${{ min }} or newer.`
        : null;
    case "fleet.refused.log.too.new.generic":
      return has("this") ? gt`This computer cannot go back to ${{ own }}` : null;
    case "fleet.local.behind":
      return has("this", "version") ? gt`This computer is still on ${{ own }}` : null;
    default:
      return null;
  }
}

export function FleetLine() {
  const hub = useHubConnection();
  const navigate = useNavigate();
  const [fleet, setFleet] = useState<HubFleet | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the line comes with the connection and changes by a push
  useEffect(() => {
    setFleet(null);
    if (!hub) return;
    void hub.hello.then(
      (hello) => setFleet(hello.fleet ?? null),
      () => undefined,
    );
    return hub.onPush((push) => {
      if (push.k === "fleet") setFleet((push.fleet as HubFleet | null) ?? null);
    });
  }, [hub]);
  const words = useFleetWords(fleet);
  if (words === null) return null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="sm"
        className={cn(
          "h-auto items-start whitespace-normal py-1.5 text-muted-foreground",
          fleet?.tone === "attention" && "text-warning-foreground",
        )}
        onClick={() => void navigate({ to: "/settings/machines" })}
      >
        <MonitorSmartphoneIcon />
        <span className="text-pretty text-xs whitespace-normal!">{words}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
