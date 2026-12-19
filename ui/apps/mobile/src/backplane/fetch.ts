/**
 * The HTTP routes the connection code asks a server for, answered from a hub's own. A hub has one
 * credential for a paired device: it is the access token, the socket ticket and the session.
 */
import {
  authDescriptor,
  descriptorOf,
  grantedScopes,
  type HubIdentity,
} from "@t3tools/backplane/environment";
import {
  AuthSessionState,
  AuthWebSocketTicketResult,
  ExecutionEnvironmentDescriptor,
} from "@t3tools/contracts";
import { hubAddress, hubPath } from "@t3tools/shared/hubAddress";
import * as DateTime from "effect/DateTime";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

const encodeDescriptor = Schema.encodeSync(ExecutionEnvironmentDescriptor);
const encodeSession = Schema.encodeSync(AuthSessionState);
const encodeTicket = Schema.encodeSync(AuthWebSocketTicketResult);

const TICKET_LIFETIME_MS = 60_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const unavailable = () => json({ message: "This hub does not serve this." }, 503);

const signedOut = () =>
  json(
    {
      _tag: "EnvironmentAuthInvalidError",
      code: "auth_invalid",
      reason: "invalid_credential",
      credentialFailureReason: "session_revoked",
      traceId: "backplane",
    },
    401,
  );

const bearerOf = (init?: RequestInit) =>
  new Headers(init?.headers).get("authorization")?.replace(/^Bearer /iu, "");

/** Who answers at an address. Null when it is not a hub, or one too old to say which it is. */
export async function hubIdentity(
  address: string,
  signal?: AbortSignal | null,
): Promise<HubIdentity | null> {
  const response = await fetch(`${address}/hello`, {
    headers: { accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null;
  const hello = (await response.json()) as Partial<HubIdentity> & { readonly backplane?: string };
  if (!hello.backplane || !hello.id) return null;
  return {
    id: hello.id,
    name: hello.name ?? "",
    version: hello.backplane,
    ...(hello.os === undefined ? {} : { os: hello.os }),
  };
}

async function accepted(address: string, init?: RequestInit): Promise<boolean> {
  const token = bearerOf(init);
  if (!token) return false;
  const response = await fetch(`${address}/client/capabilities`, {
    headers: { authorization: `Bearer ${token}`, "x-backplane-client": "native" },
    ...(init?.signal ? { signal: init.signal } : {}),
  });
  if (response.status !== 401 && !response.ok) throw new TypeError("The hub did not answer.");
  return response.ok;
}

const ROUTES: Readonly<Record<string, (address: string, init?: RequestInit) => Promise<Response>>> =
  {
    "/.well-known/t3/environment": async (address, init) => {
      const hub = await hubIdentity(address, init?.signal);
      return hub === null ? unavailable() : json(encodeDescriptor(descriptorOf(hub)));
    },
    "/api/auth/session": async (address, init) =>
      (await accepted(address, init))
        ? json(
            encodeSession({
              authenticated: true,
              auth: authDescriptor,
              scopes: grantedScopes,
              permissions: grantedScopes,
              sessionMethod: "bearer-access-token",
            }),
          )
        : signedOut(),
    "/api/auth/websocket-ticket/rpc": async (address, init) =>
      (await accepted(address, init))
        ? json(
            encodeTicket({
              ticket: Redacted.make(bearerOf(init)!),
              expiresAt: DateTime.makeUnsafe(Date.now() + TICKET_LIFETIME_MS),
            }),
          )
        : signedOut(),
  };

/** `fetch`, with those routes translated. Everything else goes out as it is. */
export const backplaneFetch: typeof globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const path = hubPath(url);
  const route = ROUTES[path];
  if (route) return route(hubAddress(url), init);
  if (path.startsWith("/api/") || path.startsWith("/oauth/")) return unavailable();
  return fetch(input, init);
};
