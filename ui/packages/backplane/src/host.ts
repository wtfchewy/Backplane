/** What differs between the apps this layer runs in. Each sets it once, before it opens a hub. */
import { hubAddress } from "@t3tools/shared/hubAddress";

export interface HubAddress {
  /** The hub's http(s) address. */
  readonly url: string;
  /** A paired device's credential. A browser sends its cookie instead. */
  readonly token?: string;
}

export interface HubHost {
  readonly storage: {
    readonly getItem: (key: string) => string | null;
    readonly setItem: (key: string, value: string) => void;
  };
  /** Whether the hub's paths are this device's too, so that a folder can be opened here. */
  readonly hubIsOnThisDevice: () => boolean;
  readonly openSocket?: (url: string) => WebSocket;
  /** Where the JavaScript engine has no `crypto` of its own. */
  readonly randomUUID?: () => string;
}

let host: HubHost | undefined;

export function configureHubHost(next: HubHost): void {
  host = next;
}

export const hubIsOnThisDevice = (): boolean => host?.hubIsOnThisDevice() ?? false;

export const hostRandomUUID = (): string | undefined => host?.randomUUID?.();

export const hubStorage = (): HubHost["storage"] | undefined => host?.storage;

export const openSocket = (url: string): WebSocket => host?.openSocket?.(url) ?? new WebSocket(url);

export function hubSocketUrl({ url, token }: HubAddress): string {
  const socket = new URL(`${hubAddress(new URL(url))}/ws`);
  socket.protocol = socket.protocol === "https:" ? "wss:" : "ws:";
  socket.search = new URLSearchParams({
    ...(token === undefined ? {} : { token }),
    data: "1",
    enc: "json",
  }).toString();
  return socket.toString();
}
