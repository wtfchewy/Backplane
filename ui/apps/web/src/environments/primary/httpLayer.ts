import { layerRemoteHttpClient } from "@t3tools/client-runtime/rpc";
import * as Layer from "effect/Layer";
import { FetchHttpClient } from "effect/http";

import { backplaneFetch } from "../../backplane/http";

/** The page is the hub's own, in a browser and in the desktop app, so its cookie goes along. */
export const layer = Layer.merge(
  layerRemoteHttpClient(backplaneFetch),
  Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" }),
);
