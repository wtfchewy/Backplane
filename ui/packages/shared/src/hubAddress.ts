/**
 * A Cloud Hub has no address of its own: its Enterprise server carries every path of the hub
 * under `/v1/relay/hub/<id>`. Any other path of an address is not part of it.
 */
const MOUNT = /^\/v1\/relay\/hub\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(?=\/|$)/iu;

/** The path in front of a hub's own paths, empty for a hub reached directly. */
export const hubMount = (pathname: string): string => MOUNT.exec(pathname)?.[0].toLowerCase() ?? "";

/** Where a hub answers, without a slash at the end. A socket's address gives its hub's. */
export function hubAddress(url: URL): string {
  const protocol = url.protocol.replace(/^ws/u, "http");
  return `${protocol}//${url.host}${hubMount(url.pathname)}`;
}

/** The hub's own path in an address under it. */
export const hubPath = (url: URL): string => url.pathname.slice(hubMount(url.pathname).length);
