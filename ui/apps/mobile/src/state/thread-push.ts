/** Commits what a thread's folder holds and pushes it, with a pull request when asked. */
import { useAtomValue } from "@effect/atom-react";
import type { HubConnection } from "@t3tools/backplane/hub";
import {
  PUSH_TIMEOUT_MS,
  type PushAction,
  pushFailure,
  pushOutcome,
} from "@t3tools/backplane/push";
import { reason } from "@t3tools/backplane/rpc";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import * as Haptics from "expo-haptics";
import { msg } from "gt-react-native";

import type { MessageResolver } from "../i18n/messages";
import { scopedThreadKey } from "../lib/scopedEntities";
import { appAtomRegistry } from "./atom-registry";

export interface ActionProgress {
  readonly phase: "idle" | "running" | "success" | "error";
  readonly label: string | null;
  readonly description: string | null;
  readonly prUrl?: string;
}

export const NO_ACTION: ActionProgress = { phase: "idle", label: null, description: null };
const RESULT_DISMISS_MS = 5_000;

const pushesAtom = Atom.make<ReadonlyMap<string, ActionProgress>>(new Map()).pipe(
  Atom.keepAlive,
  Atom.withLabel("mobile:thread-pushes"),
);

const keyOf = ({ environmentId, threadId }: ScopedThreadRef) =>
  scopedThreadKey(environmentId, threadId);

function show(thread: ScopedThreadRef, progress: ActionProgress): void {
  const next = new Map(appAtomRegistry.get(pushesAtom));
  if (progress.phase === "idle") next.delete(keyOf(thread));
  else next.set(keyOf(thread), progress);
  appAtomRegistry.set(pushesAtom, next);
}

export const dismissPush = (thread: ScopedThreadRef): void => show(thread, NO_ACTION);

export const usePushProgress = (thread: ScopedThreadRef | null): ActionProgress =>
  useAtomValue(pushesAtom, (pushes) =>
    thread === null ? NO_ACTION : (pushes.get(keyOf(thread)) ?? NO_ACTION),
  );

export async function pushThread(
  hub: HubConnection,
  thread: ScopedThreadRef,
  action: PushAction,
  resolve: MessageResolver,
): Promise<void> {
  if (appAtomRegistry.get(pushesAtom).get(keyOf(thread))?.phase === "running") return;
  show(thread, { phase: "running", label: resolve(msg("Pushing")), description: null });
  const finish = (progress: ActionProgress) => {
    show(thread, progress);
    // Best effort: devices without a haptics engine reject.
    Haptics.notificationAsync(
      progress.phase === "success"
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    ).catch(() => undefined);
    setTimeout(() => {
      if (appAtomRegistry.get(pushesAtom).get(keyOf(thread)) === progress) dismissPush(thread);
    }, RESULT_DISMISS_MS);
  };
  const done = (lines: string, pullRequest: string | null) =>
    finish({
      phase: "success",
      label: pullRequest ? resolve(msg("Pull request ready")) : resolve(msg("Pushed")),
      description: lines || null,
      ...(pullRequest ? { prUrl: pullRequest } : {}),
    });
  try {
    const { text } = await hub.call<{ readonly text: string }>(
      "viewer.git",
      { thread: thread.threadId, action },
      PUSH_TIMEOUT_MS,
    );
    const { lines, pullRequest } = pushOutcome(text);
    done(lines, pullRequest);
  } catch (error) {
    const failed = pushFailure(reason(error));
    if (failed.pullRequest) return done("", failed.pullRequest);
    finish({
      phase: "error",
      label:
        failed.step === "pr"
          ? resolve(msg("Pushed, but could not create the pull request"))
          : failed.step === "commit"
            ? resolve(msg("Could not commit"))
            : resolve(msg("Could not push")),
      description: failed.reason,
    });
  }
}
