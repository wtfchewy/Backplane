import { connectionRoutes } from "@t3tools/client-runtime/connection";
import * as Notifications from "expo-notifications";
import * as Option from "effect/Option";

import { environmentCatalog } from "../../connection/catalog";
import { appAtomRegistry } from "../../state/atom-registry";
import { alertOf, pathOf, threadPathOf, type SavedHub } from "./alert";

const savedHubs = (): ReadonlyArray<SavedHub> =>
  [...appAtomRegistry.get(environmentCatalog.catalogValueAtom).entries.values()].map((entry) => ({
    environmentId: entry.target.environmentId,
    routes: connectionRoutes(entry).flatMap(({ profile }) => {
      const value = Option.getOrNull(profile);
      return value?._tag === "BearerConnectionProfile" ? [value.httpBaseUrl] : [];
    }),
  }));

let threadOnScreen: string | null = null;

/** Called with the workspace pathname on every root navigation state change. */
export function setNotificationPathname(pathname: string): void {
  threadOnScreen = threadPathOf(pathname);
}

/** Saved hubs are read from the phone at launch, which a cold start from a tap can outrun. */
function whenHubsAreKnown(run: () => void): void {
  if (appAtomRegistry.get(environmentCatalog.catalogValueAtom).isReady) return run();
  const stop = appAtomRegistry.subscribe(environmentCatalog.catalogValueAtom, (catalog) => {
    if (!catalog.isReady) return;
    stop();
    run();
  });
}

/** An alert of the thread on screen stays quiet; a tapped one, also at launch, opens its thread. */
export function installNotificationNavigation(navigate: (href: string) => void): () => void {
  const opened = new Set<string>();
  Notifications.setNotificationHandler({
    handleNotification: (notification) => {
      const path = pathOf(alertOf(notification.request), savedHubs());
      const show = path === null || path !== threadOnScreen;
      return Promise.resolve({
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: true,
      });
    },
  });
  const open = ({ notification: { request } }: Notifications.NotificationResponse) => {
    if (opened.has(request.identifier)) return;
    opened.add(request.identifier);
    whenHubsAreKnown(() => {
      const path = pathOf(alertOf(request), savedHubs());
      if (path !== null) navigate(path);
    });
  };
  const subscription = Notifications.addNotificationResponseReceivedListener(open);
  const launched = Notifications.getLastNotificationResponse();
  if (launched) {
    open(launched);
    Notifications.clearLastNotificationResponse();
  }
  return () => {
    subscription.remove();
    Notifications.setNotificationHandler(null);
  };
}
