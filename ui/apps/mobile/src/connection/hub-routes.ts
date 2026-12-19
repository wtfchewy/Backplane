/** The addresses and credential of a paired hub, for what does not go over its socket. */
import {
  credentialConnectionId,
  CredentialStore,
  EnvironmentRegistry,
  usableRoutes,
} from "@t3tools/client-runtime/connection";
import { createRuntimeCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { hubAddress } from "@t3tools/shared/hubAddress";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { HubRoute } from "../features/hub/rescue";
import { connectionAtomRuntime } from "./runtime";

export const readHubRoutes = createRuntimeCommand(connectionAtomRuntime, {
  label: "mobile:connection:read-hub-routes",
  execute: Effect.fnUntraced(function* (environmentId: EnvironmentId) {
    const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
    const credentials = yield* CredentialStore.ConnectionCredentialStore;
    const entry = (yield* SubscriptionRef.get(registry.entries)).get(environmentId);
    const found: Array<HubRoute> = [];
    for (const { target, profile } of entry ? usableRoutes(entry) : []) {
      const saved = Option.getOrNull(profile);
      if (target._tag !== "BearerConnectionTarget" || saved?._tag !== "BearerConnectionProfile") {
        continue;
      }
      const credential = Option.getOrNull(
        yield* credentials.get(credentialConnectionId(target.connectionId)),
      );
      if (credential?._tag !== "BearerConnectionCredential") continue;
      found.push({ address: hubAddress(new URL(saved.httpBaseUrl)), token: credential.token });
    }
    return found;
  }),
});
