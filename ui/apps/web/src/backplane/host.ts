/** What the hub layer needs from a browser: the page's own hub, and where its small notes go. */
import type { HubAddress } from "@t3tools/backplane/host";
import { configureHubHost } from "@t3tools/backplane/host";

import { hubIsOnThisComputer } from "~/environments/primary/target";

/** The hub that served this page; its cookie is the credential. */
export const pageHub = (): HubAddress => ({ url: window.location.origin });

configureHubHost({
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  hubIsOnThisDevice: hubIsOnThisComputer,
});
