/** What a `backplane://` link in a message opens. The hub decides. */
import type { HubConnection } from "./hub.ts";

export const isHubLink = (href: string): boolean => /^backplane:\/\/(?!pair\b)/iu.test(href);

export interface ResolvedLink {
  readonly kind: string;
  readonly thread?: string;
  readonly project?: string;
  readonly room?: string;
  readonly page?: string;
  readonly path?: string;
  readonly line?: number;
  readonly note?: string;
}

/** `from` is the thread the link was written in: a file link is relative to it. */
export const resolveLink = (hub: HubConnection, url: string, from: string | null) =>
  hub.call<ResolvedLink>("link.resolve", { url, ...(from === null ? {} : { thread: from }) });
