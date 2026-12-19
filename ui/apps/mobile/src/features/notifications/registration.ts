/**
 * This phone's side of a hub's alerts (native/host/src/push). The hub decides what is sent and
 * when, and what is dealt with; the phone gives it a token and clears what it says is over.
 */
import { liveHub, watchLiveHub } from "@t3tools/backplane/connection";
import type { HubConnection } from "@t3tools/backplane/hub";
import * as Application from "expo-application";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";

import { environmentCatalog } from "../../connection/catalog";
import { subscribeAppActive } from "../../lib/appState";
import { makePermissionStatusAtom } from "../../lib/permissionStatusAtom";
import { appAtomRegistry } from "../../state/atom-registry";
import { alertOf } from "./alert";

interface PushState {
  readonly keys: ReadonlyArray<string>;
  readonly badge: number;
}

export type NotificationPermission = "checking" | "allowed" | "undecided" | "refused";

async function readPermission(): Promise<NotificationPermission> {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  return granted ? "allowed" : canAskAgain ? "undecided" : "refused";
}

export const notificationPermissionAtom = makePermissionStatusAtom<NotificationPermission>({
  label: "mobile:notification-permission",
  initial: "checking",
  read: readPermission,
});

const connectedHubs = (): ReadonlyArray<HubConnection> =>
  [...appAtomRegistry.get(environmentCatalog.catalogValueAtom).entries.keys()].flatMap((id) => {
    const hub = liveHub(id);
    return hub?.has("push") ? [hub] : [];
  });

let token: string | null = null;
const registered = new Map<HubConnection, string>();

async function register(hub: HubConnection, current: string): Promise<void> {
  if (registered.get(hub) === current) return;
  const environment = await Application.getIosPushNotificationServiceEnvironmentAsync();
  await hub.call("device.register", {
    token: current,
    platform: "ios",
    kind: "alert",
    env: environment === "development" ? "sandbox" : "production",
    bundle: Application.applicationId ?? "",
    name: Device.deviceName ?? Device.modelName ?? "iPhone",
  });
  registered.set(hub, current);
}

/** Takes away what was dealt with elsewhere, and counts what still waits on every hub. */
async function clearWhatIsOver(hubs: ReadonlyArray<HubConnection>): Promise<void> {
  if (hubs.length === 0) return;
  const states = await Promise.all(hubs.map((hub) => hub.call<PushState>("push.state")));
  await Notifications.setBadgeCountAsync(states.reduce((sum, state) => sum + state.badge, 0));
  // A hub that is out of reach may still be waiting on one of its own.
  if (hubs.length < appAtomRegistry.get(environmentCatalog.catalogValueAtom).entries.size) return;
  const waiting = new Set(states.flatMap((state) => state.keys));
  for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
    const { key } = alertOf(request);
    if (key !== "" && !waiting.has(key)) {
      await Notifications.dismissNotificationAsync(request.identifier);
    }
  }
}

async function sync(): Promise<void> {
  const hubs = connectedHubs();
  if ((await readPermission()) === "allowed") {
    token ??= (await Notifications.getDevicePushTokenAsync()).data as string;
    const current = token;
    await Promise.all(hubs.map((hub) => register(hub, current)));
  }
  await clearWhatIsOver(hubs);
}

const syncQuietly = () =>
  void sync().catch((cause: unknown) => console.warn("[notifications] not in step", cause));

export async function askForNotifications(): Promise<NotificationPermission> {
  await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  const permission = await readPermission();
  appAtomRegistry.set(notificationPermissionAtom, permission);
  if (permission === "allowed") await sync();
  return permission;
}

/** Each hub learns this phone's token when it connects, and is asked what still waits. */
export function installPushRegistration(): () => void {
  const stops = [watchLiveHub(syncQuietly), subscribeAppActive(syncQuietly)];
  const rotated = Notifications.addPushTokenListener(({ data }) => {
    if (typeof data !== "string" || data === token) return;
    const old = token;
    token = data;
    if (old !== null) {
      for (const hub of connectedHubs()) {
        hub.call("device.drop", { token: old }).catch(() => undefined);
      }
    }
    syncQuietly();
  });
  return () => {
    for (const stop of stops) stop();
    rotated.remove();
  };
}
