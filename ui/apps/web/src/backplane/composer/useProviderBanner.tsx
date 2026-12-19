import { useGT } from "gt-react";
import { PlugIcon } from "lucide-react";
import { useCallback, useSyncExternalStore } from "react";

import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { liveHub } from "@t3tools/backplane/connection";
import { openOnboarding } from "../onboarding/state";
import { useHubConnection } from "../settings/useHubSettings";

// Read through a function of its own: the React Compiler would keep a closure over an earlier hub.
const readNotice = () => liveHub()?.providerNotice ?? null;

/** Over the composer while the hub has no agent to send to, with the way to connect one. */
export function useProviderBanner(): ReadonlyArray<ComposerBannerStackItem> {
  const gt = useGT();
  const hub = useHubConnection();
  const notice = useSyncExternalStore(
    useCallback((changed) => hub?.onProviderNotice(changed) ?? (() => undefined), [hub]),
    readNotice,
  );
  if (!hub || notice === null) return [];
  return [
    {
      id: "no-provider",
      variant: "warning",
      icon: <PlugIcon />,
      title: notice.head,
      description: notice.text,
      // Agents are installed and signed in on the machine itself, never from a paired browser.
      actions: hub.pairedBrowser ? undefined : (
        <Button
          size="xs"
          variant="ghost"
          onClick={() => void openOnboarding({ action: "ob-go", value: "agents" })}
        >
          {gt`Connect an agent`}
        </Button>
      ),
    },
  ];
}
