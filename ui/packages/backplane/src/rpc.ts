/** What every group of handlers is written with. */
import type { WsRpcGroup } from "@t3tools/contracts";
import type * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import type { RpcGroup } from "effect/rpc";
import * as Stream from "effect/Stream";

export type WsRpcs = RpcGroup.Rpcs<typeof WsRpcGroup>;
export type Handlers = Partial<RpcGroup.HandlersFrom<WsRpcs>>;

export const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** A live stream over a callback: `start` gets `emit` and answers how to stop. */
export const live = <A, E = never>(
  start: (emit: (item: A) => void) => Effect.Effect<() => void, E>,
): Stream.Stream<A, E> =>
  Stream.callback<A, E>((queue: Queue.Queue<A, E | Cause.Done>) =>
    Effect.acquireRelease(
      start((item) => Queue.offerUnsafe(queue, item)),
      (stop) => Effect.sync(stop),
    ),
  );
