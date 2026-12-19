/** The person's other machines a thread can move to, as the hub names them. */
import { liveHub } from "@t3tools/backplane/connection";

export interface MachineChip {
  readonly value: string;
  readonly label: string;
  /** It is off: what is sent to it waits until it is back. */
  readonly away?: boolean;
}

export const THIS_MACHINE = "@here";
const FRESH_MS = 10_000;

let chips: ReadonlyArray<MachineChip> = [];
let readAt = 0;

/** Reads the machines again; a menu opens on what was read last. */
export async function readMachines(): Promise<ReadonlyArray<MachineChip>> {
  readAt = Date.now();
  const reply = await liveHub()?.call<{ readonly machines?: ReadonlyArray<MachineChip> }>(
    "threads.list",
    { limit: 1 },
  );
  chips = reply?.machines ?? [];
  return chips;
}

/** Where `thread` can go: a thread of another machine only comes here, the rest to any other. */
export const targetsOf = (
  thread: string,
  machines: ReadonlyArray<MachineChip>,
): ReadonlyArray<MachineChip> =>
  machines.filter(({ value }) =>
    thread.includes("~") ? value === THIS_MACHINE : value !== THIS_MACHINE && value !== "",
  );

export function canMoveMachine(thread: string): boolean {
  if (Date.now() - readAt > FRESH_MS) void readMachines().catch(() => undefined);
  return targetsOf(thread, chips).length > 0;
}
