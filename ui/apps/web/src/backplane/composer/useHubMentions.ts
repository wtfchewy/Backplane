import { useEffect, useState } from "react";

import { useLiveHub } from "../viewers/useHardwareViews";

/** `@` a bot, `#` a room, `%` a project, `&` a model, `~` a machine. Threads come from the sidebar. */
const SIGILS = ["@", "#", "%", "&", "~"] as const;
export type MentionSigil = (typeof SIGILS)[number];

export interface HubMention {
  readonly sigil: MentionSigil;
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  /** What goes into the draft: the word every client draws and every agent reads. */
  readonly word: string;
}

const TYPING_MS = 80;
const LIMIT = 6;
const NONE: ReadonlyArray<HubMention> = [];

/** The hub's names that match what follows an `@`; null asks for nothing. */
export function useHubMentions(
  query: string | null,
  thread: string | null,
): ReadonlyArray<HubMention> {
  const hub = useLiveHub();
  const [found, setFound] = useState(NONE);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- searches the hub for the word being typed
  useEffect(() => {
    if (!hub || query === null) return;
    let current = true;
    const due = setTimeout(() => {
      const ask = (kind: MentionSigil) =>
        hub.call<{ readonly items: ReadonlyArray<HubMention> }>("mentions.list", {
          q: query,
          kind,
          limit: LIMIT,
          ...(thread === null ? {} : { thread }),
        });
      void Promise.all(SIGILS.map(ask)).then(
        (lists) => current && setFound(lists.flatMap(({ items }) => items)),
        () => undefined,
      );
    }, TYPING_MS);
    return () => {
      current = false;
      clearTimeout(due);
    };
  }, [hub, query, thread]);
  return query === null ? NONE : found;
}
