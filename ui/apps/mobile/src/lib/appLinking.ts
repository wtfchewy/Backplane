import type { NavigationState, PartialState } from "@react-navigation/native";

/**
 * The Expo dev client launches the app via
 * <scheme>://expo-development-client/?url=<packager> — that URL addresses
 * the launcher, not app navigation. Without this filter it falls through
 * to the NotFound wildcard route on every dev launch.
 */
export function shouldHandleAppLink(url: string): boolean {
  // Only the route: a thread link's ?prompt= may mention either lifecycle URL.
  const route = url.split(/[?#]/)[0] ?? "";
  return (
    !route.includes("://expo-development-client") &&
    !route.includes("://expo-sharing") &&
    !/^backplane(-gpui)?:\/*$/.test(url)
  );
}

/**
 * A file path param spanning every remaining segment. React Navigation 7 has no `:param*`
 * wildcard; it reads that as a one-segment param named `path*`.
 */
export const FILE_PATH_LINK_PARAM = ":path(.+)";

/** Keep the published draft URLs while using the root thread screen. */
export function restoreDraftLinkState(
  state: PartialState<NavigationState> | undefined,
  path: string,
) {
  const pathname = path.split("?")[0]?.replace(/^\/+|\/+$/g, "");
  if (!state || !pathname || !/^new\/draft(?:\/|$)/.test(pathname)) return state;
  const target = state.routes.at(-1);
  if (!target) return state;
  // The draft screen checks out its branch on mount; the checkout comes from the draft, not the link.
  const {
    branch: _branch,
    worktreePath: _worktreePath,
    ...draft
  } = (target.params ?? {}) as {
    readonly [param: string]: unknown;
  };
  const routes = state.routes.slice(0, -1);
  routes.push({ name: "Thread", params: { draft } });
  if (pathname !== "new/draft") routes.push(target);
  return { ...state, index: routes.length - 1, routes };
}
