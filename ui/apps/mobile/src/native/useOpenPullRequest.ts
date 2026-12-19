import { tryOpenWebLink } from "../lib/openExternalUrl";

/** The hub has no page of its own for a pull request, so it opens where it lives. */
export function useOpenPullRequest(_options?: {
  readonly replace?: boolean;
  readonly context?: { readonly environmentId: string; readonly projectId: string } | undefined;
}) {
  return openPullRequest;
}

function openPullRequest(url: string): Promise<boolean> {
  return tryOpenWebLink(url, "pull-request");
}
