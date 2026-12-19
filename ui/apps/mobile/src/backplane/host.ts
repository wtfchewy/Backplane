/** What the hub layer needs from a phone: a small store it can read at once, and a socket. */
import { configureHubHost } from "@t3tools/backplane/host";
import Storage from "expo-sqlite/kv-store";

import { uuidv4 } from "../lib/uuid";
import { openNativeSocket } from "../native/nativeWebSocket";

configureHubHost({
  storage: {
    getItem: (key) => Storage.getItemSync(key),
    setItem: (key, value) => Storage.setItemSync(key, value),
  },
  hubIsOnThisDevice: () => false,
  openSocket: openNativeSocket,
  randomUUID: uuidv4,
});
