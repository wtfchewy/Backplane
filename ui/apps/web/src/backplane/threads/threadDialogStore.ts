import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

/** The dialog open about a thread: what its agent was told, or the machine it should move to. */
export const useThreadDialog = create<{
  readonly kind: "context" | "move" | null;
  readonly thread: ScopedThreadRef | null;
}>(() => ({ kind: null, thread: null }));

export const openThreadContext = (thread: ScopedThreadRef): void =>
  useThreadDialog.setState({ kind: "context", thread });
export const openMoveMachine = (thread: ScopedThreadRef): void =>
  useThreadDialog.setState({ kind: "move", thread });
/** Keeps the thread, so the dialog does not empty while it fades. */
export const closeThreadDialog = (): void => useThreadDialog.setState({ kind: null });
