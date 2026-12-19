import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as ExpoCrypto from "expo-crypto";

import { layerRemoteHttpClient } from "@t3tools/client-runtime/rpc";

import { backplaneFetch } from "../backplane/fetch";
import "../backplane/host";
import * as NoRelay from "../backplane/noRelay";
import { BackplaneSocket } from "@t3tools/backplane/server";
import { hubAddress } from "@t3tools/shared/hubAddress";
import * as Socket from "effect/socket/Socket";
import * as Persistence from "../persistence/layer";
import { disposeOnFoundationReplace, type FoundationHotModule } from "./foundation-fast-refresh";
import { isProtectedDataAvailableSync, whenProtectedDataAvailable } from "./protectedData";

declare const module: { readonly hot?: FoundationHotModule } | undefined;

const layerHttpClient = layerRemoteHttpClient(backplaneFetch);

/** `fetch.ts` gives a paired device's credential out as the ticket. */
const layerWebSocketConstructor = Layer.succeed(Socket.WebSocketConstructor, (address) => {
  const url = new URL(address);
  const token = url.searchParams.get("wsTicket");
  return new BackplaneSocket({
    url: hubAddress(url),
    ...(token === null ? {} : { token }),
  });
});

const layerSecureRandom = Layer.succeed(
  SecureRandom.SecureRandom,
  SecureRandom.make(ExpoCrypto.getRandomBytes),
);

type RuntimeLayerSource =
  | typeof layerSecureRandom
  | typeof NoRelay.layer
  | typeof layerWebSocketConstructor
  | typeof layerHttpClient
  | typeof Persistence.layer;

const layerRuntime = Layer.mergeAll(
  NoRelay.layer,
  layerSecureRandom,
  layerWebSocketConstructor,
).pipe(
  Layer.provideMerge(layerHttpClient),
  Layer.provideMerge(Persistence.layer),
  // These layers read the keychain and the database while they build, and a
  // failed build is kept for the life of the process.
  Layer.provide(
    Layer.effectDiscard(
      Effect.suspend(() =>
        isProtectedDataAvailableSync() ? Effect.void : Effect.promise(whenProtectedDataAvailable),
      ),
    ),
  ),
);

export const runtime: ManagedRuntime.ManagedRuntime<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = ManagedRuntime.make(layerRuntime);

export const layer: Layer.Layer<
  Layer.Success<RuntimeLayerSource>,
  Layer.Error<RuntimeLayerSource>
> = Layer.effectContext(runtime.contextEffect);

disposeOnFoundationReplace(typeof module === "undefined" ? undefined : module.hot, () =>
  runtime.dispose(),
);
