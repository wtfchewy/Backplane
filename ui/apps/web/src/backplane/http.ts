/**
 * The few HTTP routes the UI reads before and beside its socket. The hub signs a browser in
 * with its own pairing page before this app loads, so the session is already granted here.
 */
import { AuthSessionState, ExecutionEnvironmentDescriptor } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { hubHello } from "@t3tools/backplane/connection";
import { pageHub } from "./host";
import { authDescriptor, descriptorOf, grantedScopes } from "@t3tools/backplane/environment";

const json = (body: unknown, status = 200) => Response.json(body, { status });

const encodeDescriptor = Schema.encodeSync(ExecutionEnvironmentDescriptor);
const encodeSession = Schema.encodeSync(AuthSessionState);

async function descriptor(): Promise<Response> {
  try {
    return json(encodeDescriptor(descriptorOf(await hubHello(pageHub()))));
  } catch {
    return json({ message: "The hub is not reachable." }, 503);
  }
}

const session = () =>
  json(
    encodeSession({
      authenticated: true,
      auth: authDescriptor,
      scopes: grantedScopes,
      permissions: grantedScopes,
      sessionMethod: "browser-session-cookie",
    }),
  );

const ROUTES: Readonly<Record<string, () => Response | Promise<Response>>> = {
  "/.well-known/t3/environment": descriptor,
  "/api/auth/session": session,
};

/** `fetch`, with the UI's own server routes answered in the page. */
export const backplaneFetch: typeof globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, window.location.href);
  if (url.origin !== window.location.origin) return globalThis.fetch(input, init);
  const route = ROUTES[url.pathname];
  if (route) return route();
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/oauth/")) {
    return json({ message: "Backplane does not serve this route." }, 503);
  }
  return globalThis.fetch(input, init);
};
