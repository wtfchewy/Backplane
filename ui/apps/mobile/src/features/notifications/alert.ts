/** A hub's alert as it arrives (native/host/src/push/apns.rs), and the page it opens. */
import type { NotificationRequest } from "expo-notifications";

export interface HubAlert {
  readonly thread: string;
  /** `account:<id>` opens that account's sign-in instead of the thread. */
  readonly link: string;
  /** The address of the hub that sent it. */
  readonly hub: string;
  /** What a clear from the hub names it by. */
  readonly key: string;
}

export interface SavedHub {
  readonly environmentId: string;
  readonly routes: ReadonlyArray<string>;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function alertOf(request: Pick<NotificationRequest, "content" | "trigger">): HubAlert {
  const { trigger } = request;
  // The whole payload is on the trigger; `content.data` holds only Expo's own part of one.
  const payload =
    trigger !== null && "payload" in trigger && trigger.payload
      ? trigger.payload
      : request.content.data;
  return {
    thread: text(payload?.["thread"]),
    link: text(payload?.["link"]),
    hub: text(payload?.["hub"]),
    key: text(payload?.["key"]),
  };
}

const originOf = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
};

/** The hub an alert is from, by its address; the only one there is when it names none we know. */
export function senderOf(alert: HubAlert, hubs: ReadonlyArray<SavedHub>): SavedHub | undefined {
  const origin = originOf(alert.hub);
  const named = hubs.find((hub) => origin !== "" && hub.routes.some((r) => originOf(r) === origin));
  return named ?? (hubs.length === 1 ? hubs[0] : undefined);
}

export function pathOf(alert: HubAlert, hubs: ReadonlyArray<SavedHub>): string | null {
  const hub = senderOf(alert, hubs);
  if (hub === undefined) return null;
  const environment = encodeURIComponent(hub.environmentId);
  if (alert.link.startsWith("account:")) {
    const account = encodeURIComponent(alert.link.slice("account:".length));
    return `/settings/hubs/${environment}/accounts?account=${account}`;
  }
  return alert.thread === "" ? null : `/threads/${environment}/${encodeURIComponent(alert.thread)}`;
}

/** The thread a page shows, as `pathOf` writes it. */
export const threadPathOf = (pathname: string): string | null =>
  /^\/threads\/[^/]+\/[^/]+/u.exec(pathname)?.[0] ?? null;
