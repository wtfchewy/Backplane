/** Lets a mouse's Back and Forward buttons step through the sidebar, which knows its own order. */
export type ThreadStep = "previous" | "next";

const listeners = new Set<(step: ThreadStep) => void>();

export function stepThread(step: ThreadStep): void {
  for (const listener of listeners) listener(step);
}

export function onThreadStep(listener: (step: ThreadStep) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
