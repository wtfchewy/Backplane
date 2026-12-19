import { descriptorOf } from "@t3tools/backplane/environment";
import {
  BearerConnectionCredential,
  BearerConnectionProfile,
  BearerConnectionRegistration,
  BearerConnectionTarget,
  ConnectionBlockedError,
  ConnectionOnboarding,
  EnvironmentRegistry,
} from "@t3tools/client-runtime/connection";
import { translatableDetail } from "@t3tools/client-runtime/errors";
import {
  createAtomCommandScheduler,
  createRuntimeCommand,
} from "@t3tools/client-runtime/state/runtime";
import { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Device from "expo-device";
import { msg } from "gt-react-native";

import { pair, PairingError, type Invitation, type PairedHub } from "../backplane/pairing";
import { connectionAtomRuntime } from "./runtime";

const onboardingScheduler = createAtomCommandScheduler();

const connectionId = (hub: PairedHub, route: string) => `bearer:${hub.id}:${route}`;

/** Saves each address of the hub as a route of one environment, the one that answered first. */
const registerHub = Effect.fn("mobile.connection.registerHub")(function* (hub: PairedHub) {
  const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
  const environmentId = EnvironmentId.make(hub.id);
  const label = descriptorOf(hub).label;
  for (const route of hub.routes) {
    const id = connectionId(hub, route);
    yield* registry.register(
      new BearerConnectionRegistration({
        target: new BearerConnectionTarget({ environmentId, label, connectionId: id }),
        profile: new BearerConnectionProfile({
          connectionId: id,
          environmentId,
          label,
          httpBaseUrl: `${route}/`,
          wsBaseUrl: `${route.replace(/^http/u, "ws")}/`,
        }),
        credential: new BearerConnectionCredential({ token: hub.token }),
      }),
    );
  }
  yield* registry
    .setEnabled(environmentId, true)
    .pipe(Effect.catchTags({ EnvironmentNotRegisteredError: () => Effect.void }));
  return environmentId;
});

export const pairHub = createRuntimeCommand(connectionAtomRuntime, {
  label: "mobile:connection:pair-hub",
  scheduler: onboardingScheduler,
  concurrency: {
    mode: "singleFlight",
    key: (input: Invitation) => input.secret,
  },
  execute: (input: Invitation) =>
    Effect.tryPromise({
      try: () => pair(input, Device.deviceName ?? Device.modelName ?? "iPhone"),
      catch: (cause) =>
        new ConnectionBlockedError({
          reason: "configuration",
          ...(cause instanceof PairingError
            ? cause.detail
            : translatableDetail(msg("Pairing did not finish."))),
        }),
    }).pipe(Effect.flatMap(registerHub)),
});

export const registerPairedHub = createRuntimeCommand(connectionAtomRuntime, {
  label: "mobile:connection:register-paired-hub",
  scheduler: onboardingScheduler,
  concurrency: { mode: "serial", key: (hub: PairedHub) => hub.id },
  execute: registerHub,
});

export const updateBearerConnection = createRuntimeCommand(connectionAtomRuntime, {
  label: "mobile:connection:update-bearer",
  scheduler: onboardingScheduler,
  concurrency: {
    mode: "serial",
    key: (input: { readonly environmentId: EnvironmentId }) => input.environmentId,
  },
  execute: (input: { readonly environmentId: EnvironmentId; readonly httpBaseUrl: string }) =>
    ConnectionOnboarding.ConnectionOnboarding.pipe(
      Effect.flatMap((onboarding) => onboarding.updateBearer(input)),
    ),
});

export const reachesEnvironment = createRuntimeCommand(connectionAtomRuntime, {
  label: "mobile:connection:reaches-environment",
  execute: (input: { readonly host: string; readonly environmentId: EnvironmentId }) =>
    ConnectionOnboarding.ConnectionOnboarding.pipe(
      Effect.flatMap((onboarding) => onboarding.reaches(input)),
    ),
});
