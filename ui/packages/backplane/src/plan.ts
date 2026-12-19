/**
 * Plan mode: the agent looks around and proposes a plan before it edits. The hub keeps it for a
 * thread, for one turn or until it is turned off; a thread that is not made yet keeps it here.
 */
import { liveHubStore } from "./connection.ts";
import type { HubThread } from "./hub.ts";
import type { HubStore } from "./store.ts";

export type PlanChoice = "off" | "once" | "always";

const CYCLE: Readonly<Record<PlanChoice, PlanChoice>> = {
  off: "once",
  once: "always",
  always: "off",
};

/** What Shift+Tab turns it to. */
export const nextPlan = (choice: PlanChoice): PlanChoice => CYCLE[choice];

export function planOf(thread: Pick<HubThread, "planMode"> | undefined): PlanChoice {
  const plan = thread?.planMode;
  if (plan?.interaction !== "plan") return "off";
  return plan.once ? "once" : "always";
}

/** Only Claude plans first; the hub keeps no such mode for another agent. */
export const plansFirst = (provider: string) => provider === "claude";

const drafted = new Map<string, PlanChoice>();
const listeners = new Set<() => void>();

export const currentPlan = (thread: string): PlanChoice => {
  const held = liveHubStore()?.threads.get(thread);
  return held ? planOf(held) : (drafted.get(thread) ?? "off");
};

export function watchPlans(listener: () => void): () => void {
  listeners.add(listener);
  const off = liveHubStore()?.watchShell(listener);
  return () => {
    listeners.delete(listener);
    off?.();
  };
}

async function tell(store: HubStore, thread: string, choice: PlanChoice): Promise<void> {
  const { thread: row } = await (choice === "once"
    ? store.hub.call<{ readonly thread?: HubThread }>("thread.planonce", { thread, on: true })
    : store.hub.call<{ readonly thread?: HubThread }>("thread.pick", {
        thread,
        action: "interaction",
        value: choice === "always" ? "plan" : "default",
      }));
  if (row) store.putThread(row);
}

export async function setPlan(thread: string, choice: PlanChoice): Promise<void> {
  const store = liveHubStore();
  if (store?.threads.has(thread)) return tell(store, thread, choice);
  drafted.set(thread, choice);
  for (const listener of listeners) listener();
}

/** Gives a thread just made the mode its draft had, before its first message. */
export async function planNewThread(store: HubStore, thread: HubThread): Promise<void> {
  const choice = drafted.get(thread.id) ?? "off";
  drafted.delete(thread.id);
  if (choice !== "off" && plansFirst(thread.provider)) await tell(store, thread.id, choice);
}
