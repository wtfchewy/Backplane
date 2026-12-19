/** Backplane has no relay of T3's kind; the connection code still asks for the service. */
import { ManagedRelay } from "@t3tools/client-runtime/relay";
import { RelayMobileClientId } from "@t3tools/contracts/relay";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

const noKey = new ManagedRelay.ManagedRelayDpopKeyLoadError({
  keyStore: "expo-secure-store",
  cause: "Backplane has no relay.",
});

export const layer = ManagedRelay.layer({
  relayUrl: "http://relay.invalid",
  clientId: RelayMobileClientId,
}).pipe(
  Layer.provideMerge(
    Layer.succeed(
      ManagedRelay.ManagedRelayDpopSigner,
      ManagedRelay.ManagedRelayDpopSigner.of({
        thumbprint: Effect.fail(noKey),
        createProof: () => Effect.die(noKey),
      }),
    ),
  ),
);
