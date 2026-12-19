import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";

import { useOpenLinkedThread } from "./useOpenLinkedThread";

/** Opens a thread that a link or chip points at. */
export function useOpenThreadLink(_viaEnvironmentId: EnvironmentId | null) {
  const openThread = useOpenLinkedThread();
  return (thread: ScopedThreadRef, _title: string | null = null) =>
    openThread({
      environmentId: String(thread.environmentId),
      threadId: String(thread.threadId),
    });
}
