/** A long list being picked from. It holds a callback, which a route's params cannot. */
import { useSyncExternalStore } from "react";

export interface OptionPick {
  readonly title: string;
  readonly placeholder: string;
  readonly current: string;
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly choose: (value: string) => void;
}

let offered: OptionPick | null = null;
const listeners = new Set<() => void>();

export function offerOptions(pick: OptionPick): void {
  offered = pick;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useOfferedOptions = (): OptionPick | null =>
  useSyncExternalStore(subscribe, () => offered);
