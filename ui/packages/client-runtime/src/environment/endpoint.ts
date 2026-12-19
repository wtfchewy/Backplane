import { hubMount } from "@t3tools/shared/hubAddress";

export * from "@t3tools/shared/advertisedEndpoint";

export const environmentEndpointUrl = (httpBaseUrl: string, pathname: string): string => {
  const url = new URL(httpBaseUrl);
  url.pathname = `${hubMount(url.pathname)}${pathname}`;
  url.search = "";
  url.hash = "";
  return url.toString();
};
