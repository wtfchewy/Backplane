import { type HubUpdate, updateButton } from "@t3tools/backplane/update";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { DesktopUpdateStatusIcon } from "~/components/sidebar/DesktopUpdateStatusIcon";
import { SidebarMenuItem } from "~/components/ui/sidebar";
import { toastManager } from "~/components/ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useHubConnection } from "../settings/useHubSettings";
import { showRefusal } from "../threads/failed";

const IDLE_MS = 5 * 60_000;
const BUSY_MS = 2_000;

/** The hub's own update: shown once there is one to install, gone again when it is in. */
export function SidebarUpdate() {
  const gt = useGT();
  const hub = useHubConnection();
  const [update, setUpdate] = useState<HubUpdate | null>(null);
  const button = updateButton(update);
  const busy = button !== null && button.press === null;
  const loadedFrom = useRef<string | null>(null);

  useEffect(() => {
    if (!hub) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      // A paired browser may not ask for updates, and is shown none.
      const { pairedBrowser } = await hub.hello;
      if (stopped || pairedBrowser) return;
      try {
        const next = await hub.call<HubUpdate>("update.status");
        if (!stopped) setUpdate(next);
      } catch {
        // The hub is restarting; the next connection asks again.
      }
      if (!stopped) timer = setTimeout(() => void refresh(), busy ? BUSY_MS : IDLE_MS);
    };
    void refresh().catch(() => undefined);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [hub, busy]);

  // The hub serves this page, so one that came back newer has a newer page too.
  useEffect(() => {
    if (!hub) return;
    void hub.hello.then(
      ({ version }) => {
        const before = loadedFrom.current;
        loadedFrom.current = version;
        if (before === null || before === version) return;
        toastManager.add({
          type: "success",
          title: gt`Backplane was updated to ${{ version }}`,
          description: gt`Reload to use the new version.`,
          timeout: 0,
          actionProps: { children: gt`Reload`, onClick: () => window.location.reload() },
        });
      },
      () => undefined,
    );
  }, [hub, gt]);

  if (button === null || update === null) return null;

  const press = () => {
    if (!hub || button.press === null) return;
    void hub
      .call<HubUpdate>(button.press)
      .then(setUpdate, showRefusal(gt`Backplane was not updated`));
  };
  const label = update.line || gt`Update available`;
  return (
    <SidebarMenuItem data-sidebar-update="" className="ms-auto shrink-0">
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={label}
              aria-disabled={busy || undefined}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-full bg-sidebar-control-surface text-sidebar-foreground outline-hidden ring-ring transition-colors focus-visible:ring-2 focus-visible:ring-inset",
                busy ? "cursor-not-allowed" : "cursor-pointer hover:bg-sidebar-row-hover",
              )}
              onClick={press}
            >
              <DesktopUpdateStatusIcon
                status={button.icon}
                downloadPercent={null}
                isCheckAnimating={button.icon === "checking"}
              />
            </button>
          }
        />
        <TooltipPopup align="center" side="top" variant="glass">
          {label}
        </TooltipPopup>
      </Tooltip>
    </SidebarMenuItem>
  );
}
