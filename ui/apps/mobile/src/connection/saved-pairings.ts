/**
 * Hubs the app was paired with before this client. Each is taken over once it answers and says
 * which hub it is; until then its link stays where it was, so nobody has to pair again.
 */
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { AsyncResult, Atom } from "effect/reactivity";
import { requireOptionalNativeModule } from "expo";

import { isCloudPairing, pairedBefore, readSavedPairing } from "../backplane/pairing";
import { subscribeAppActive } from "../lib/appState";
import { appAtomRegistry } from "../state/atom-registry";
import { registerPairedHub } from "./onboarding";

const native = requireOptionalNativeModule<{
  readonly savedPairings: () => Promise<ReadonlyArray<string>>;
  readonly keepSavedPairings: (links: ReadonlyArray<string>) => Promise<void>;
}>("T3NativeControls");

/** The addresses of hubs that did not answer yet, or must be updated first. */
export const waitingPairingsAtom = Atom.make<ReadonlyArray<string>>([]).pipe(
  Atom.keepAlive,
  Atom.withLabel("mobile:waiting-pairings"),
);

async function takeOver(link: string): Promise<boolean> {
  const hub = await pairedBefore(link);
  if (hub === null) return false;
  return AsyncResult.isSuccess(
    await runAtomCommand(appAtomRegistry, registerPairedHub, hub, {
      label: registerPairedHub.label,
    }),
  );
}

async function takeOverAll(): Promise<void> {
  const saved = (await native?.savedPairings()) ?? [];
  if (saved.length === 0) return;
  const links = saved.filter((link) => readSavedPairing(link) !== null && !isCloudPairing(link));
  const done = await Promise.all(links.map(takeOver));
  const left = links.filter((_, index) => !done[index]);
  // Kept until this app can sign in to their account.
  const cloud = saved.filter(isCloudPairing);
  if (left.length + cloud.length < saved.length) {
    await native?.keepSavedPairings([...left, ...cloud]);
  }
  appAtomRegistry.set(
    waitingPairingsAtom,
    left.map((link) => new URL(link).host),
  );
}

export function installSavedPairings(): () => void {
  let running: Promise<void> | null = null;
  const run = () => {
    running ??= takeOverAll()
      .catch((cause: unknown) => console.warn("[pairing] could not take over saved hubs", cause))
      .finally(() => {
        running = null;
      });
  };
  run();
  return subscribeAppActive(run);
}
