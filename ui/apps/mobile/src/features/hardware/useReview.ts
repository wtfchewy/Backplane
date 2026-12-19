/** The comments left on a board or a schematic. The agent reads the open ones with its next message. */
import type { HubConnection } from "@t3tools/backplane/hub";
import {
  commentThreads,
  type CommentThread,
  type ReviewComment,
} from "@t3tools/backplane/hardware/comments";
import type { Spot } from "@t3tools/backplane/hardware/viewer";
import { reason } from "@t3tools/backplane/rpc";
import { isProjectHome } from "@t3tools/backplane/views";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";

import * as Dialog from "../../components/ui/Dialog";
import { useHubRead } from "./useHubRead";

export interface Review {
  readonly threads: ReadonlyArray<CommentThread>;
  readonly ask: (op: string, more: Readonly<Record<string, unknown>>) => Promise<boolean>;
  /** The place a new comment is about. */
  readonly spot: Spot | null;
  readonly commentOn: (spot: Spot | null) => void;
  /** The comment whose pin was pressed. */
  readonly shown: string;
  readonly show: (id: string) => void;
}

const NONE: ReadonlyArray<ReviewComment> = [];

export function useReview(
  environmentId: EnvironmentId,
  hub: HubConnection,
  thread: string,
): Review {
  const gt = useGT();
  const { value, refresh } = useHubRead<{ readonly comments: ReadonlyArray<ReviewComment> }>(
    environmentId,
    "review.list",
    isProjectHome(thread) ? null : thread,
  );
  const [spot, setSpot] = useState<Spot | null>(null);
  const [shown, setShown] = useState("");
  return {
    threads: commentThreads(value?.comments ?? NONE),
    ask: (op, more) =>
      hub.call("review.comment", { thread, op, ...more }).then(
        () => {
          refresh();
          return true;
        },
        (error: unknown) => {
          Dialog.alert(gt`Could not save the comment`, reason(error));
          return false;
        },
      ),
    spot,
    commentOn: (next) => {
      setSpot(next);
      setShown("");
    },
    shown,
    show: setShown,
  };
}
