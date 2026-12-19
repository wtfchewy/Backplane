/** Pairing with a hub (docs/pairing.md): an invitation is exchanged once for this phone's own credential. */
import type { HubIdentity } from "@t3tools/backplane/environment";
import { translatableDetail } from "@t3tools/client-runtime/errors";
import { hubAddress, hubMount } from "@t3tools/shared/hubAddress";
import { msg } from "gt-react-native";

import { hubIdentity } from "./fetch";

const SECRET = /^(?:[a-f0-9]{32}|[A-Z2-9]{8})$/u;
const TOKEN = /^[a-f0-9]{32}$/u;
const APP_LINK = /^backplane[a-z-]*:$/u;
const ENROLL_TIMEOUT_MS = 8_000;

export interface Invitation {
  readonly secret: string;
  /** The hub's addresses, the one to try first at the front. */
  readonly routes: ReadonlyArray<string>;
}

export interface PairedHub extends HubIdentity {
  readonly id: string;
  readonly token: string;
  /** The address that answered, then the others the invitation named. */
  readonly routes: ReadonlyArray<string>;
}

type Detail = ReturnType<typeof translatableDetail>;

export class PairingError extends Error {
  readonly detail: Detail;
  constructor(detail: Detail) {
    super(detail.detail);
    this.detail = detail;
  }
}

function parse(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function addressIn(value: string): string | null {
  const url = parse(value);
  const isHub = url !== null && /^https?:$/u.test(url.protocol) && !url.username && !url.password;
  return isHub ? hubAddress(url) : null;
}

function otherRoutes(value: string | null): ReadonlyArray<string> {
  try {
    const routes: unknown = JSON.parse(value ?? "[]");
    return Array.isArray(routes) ? routes.filter((route) => typeof route === "string") : [];
  } catch {
    return [];
  }
}

/** Reads a pairing link, or the `backplane://pair?url=` link that wraps one. */
export function readInvitation(text: string): Invitation | null {
  const link = parse(text.trim());
  if (link === null) return null;
  if (APP_LINK.test(link.protocol)) {
    const wrapped = link.searchParams.get("url");
    return wrapped === null ? null : readInvitation(wrapped);
  }
  const address = addressIn(link.href);
  const fields = new URLSearchParams(link.hash.slice(1));
  const secret = (fields.get("invite") ?? fields.get("code") ?? "").trim();
  if (address === null || !SECRET.test(secret)) return null;
  const routes = otherRoutes(fields.get("routes")).map(addressIn);
  return {
    secret,
    routes: [...new Set([address, ...routes.filter((route) => route !== null)])],
  };
}

/** A pairing the app kept before this client: the hub's address and this phone's credential. */
export function readSavedPairing(link: string): { address: string; token: string } | null {
  const url = parse(link.trim());
  if (url && APP_LINK.test(url.protocol)) {
    return readSavedPairing(url.searchParams.get("url") ?? "");
  }
  const token = new URLSearchParams(url?.hash.slice(1)).get("token") ?? "";
  const address = url && addressIn(url.href);
  return address && TOKEN.test(token) ? { address, token } : null;
}

/** A hub of the old app's Cloud account: its credential is the account's, not a paired device's. */
export const isCloudPairing = (link: string): boolean =>
  hubMount(parse(link.trim())?.pathname ?? "") !== "";

/** The short code a hub shows beside its address. */
export function invitationFromCode(address: string, code: string): Invitation | null {
  const secret = code.replace(/[\s-]/gu, "").toUpperCase();
  const typed = address.trim();
  const route = addressIn(typed.includes("://") ? typed : `http://${typed}`);
  return route === null || !/^[A-Z2-9]{8}$/u.test(secret) ? null : { secret, routes: [route] };
}

const REFUSALS: Readonly<Record<string, Detail>> = {
  wrong_code: translatableDetail(msg("That code is not correct. Check it and try again.")),
  expired_code: translatableDetail(
    msg("This invitation expired. Create another in Settings, Devices on the hub."),
  ),
  used_code: translatableDetail(msg("This invitation has already been used. Create a new one.")),
  revoked_code: translatableDetail(
    msg("This invitation was revoked. Create a new one in Settings, Devices on the hub."),
  ),
  rate_limited: translatableDetail(msg("Too many attempts. Wait a minute and try again.")),
  storage_unavailable: translatableDetail(
    msg("The hub could not save this pairing. Try again later."),
  ),
};

const UNREACHABLE = translatableDetail(
  msg(
    "The hub did not answer. Check its address, and that this device is on the same network or tailnet.",
  ),
);
const ONLY_ITSELF = translatableDetail(
  msg(
    "That address works only on the hub’s own computer. Turn on Tailscale or the local network there, then make a new invitation.",
  ),
);
const TOO_OLD = translatableDetail(
  msg("That is not a Backplane hub, or it is too old for this app. Update it first."),
);

const isOwnComputer = (route: string) => /^(?:localhost|127\.|\[::1\])/u.test(new URL(route).host);

/** Null when the hub is out of reach, or too old for this app. */
export async function pairedBefore(link: string): Promise<PairedHub | null> {
  const saved = readSavedPairing(link);
  if (saved === null) return null;
  const hub = await hubIdentity(saved.address, AbortSignal.timeout(ENROLL_TIMEOUT_MS)).catch(
    () => null,
  );
  return !hub?.id ? null : { ...hub, id: hub.id, token: saved.token, routes: [saved.address] };
}

async function enroll(route: string, secret: string, deviceName: string): Promise<string> {
  const response = await fetch(`${route}/auth/enroll`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "x-backplane-client": "native",
      // Headers hold ASCII only.
      "x-backplane-name": deviceName.replace(/[^\x20-\x7e]/gu, ""),
    },
    signal: AbortSignal.timeout(ENROLL_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => ({}))) as {
    readonly token?: string;
    readonly error?: string;
  };
  if (response.ok && body.token && TOKEN.test(body.token)) return body.token;
  throw new PairingError(REFUSALS[body.error ?? ""] ?? UNREACHABLE);
}

/**
 * An address that cannot be reached gives way to the next. The first that answers decides: the
 * next is the same hub, and every guess counts against its limit.
 */
export async function pair(invitation: Invitation, deviceName: string): Promise<PairedHub> {
  // A simulator does share its computer's loopback address.
  const usable = __DEV__
    ? invitation.routes
    : invitation.routes.filter((route) => !isOwnComputer(route));
  if (usable.length === 0) throw new PairingError(ONLY_ITSELF);
  for (const route of usable) {
    const hub = await hubIdentity(route, AbortSignal.timeout(ENROLL_TIMEOUT_MS)).catch(
      () => undefined,
    );
    if (hub === undefined) continue;
    // Before the code is spent.
    if (!hub?.id) throw new PairingError(TOO_OLD);
    const token = await enroll(route, invitation.secret, deviceName);
    return {
      ...hub,
      id: hub.id,
      token,
      routes: [route, ...usable.filter((other) => other !== route)],
    };
  }
  throw new PairingError(UNREACHABLE);
}
