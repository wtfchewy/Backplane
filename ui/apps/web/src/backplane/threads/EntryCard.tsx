/** The messages the hub has more to show of than their text. */
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { HandoffCard } from "./HandoffCard";
import { NewsCard } from "./NewsCard";
import { TerminalCard } from "./TerminalCard";
import { useHubEntry } from "./useHubEntry";

/** The card of message `id`, or `children` when it is only text. */
export function EntryCard(props: {
  readonly id: string;
  readonly threadRef: ScopedThreadRef | null;
  readonly children: ReactNode;
}) {
  const { id, threadRef } = props;
  const entry = useHubEntry(threadRef?.threadId ?? "", id);
  if (!entry || !threadRef) return props.children;
  const place = { environmentId: threadRef.environmentId, thread: threadRef.threadId };
  if (entry.push) return <NewsCard id={id} news={entry.push} {...place} />;
  if (entry.handoff) return <HandoffCard handoff={entry.handoff} {...place} />;
  if (entry.term) return <TerminalCard id={id} terminal={entry.term} {...place} />;
  return props.children;
}
