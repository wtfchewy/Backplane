import type { EnvironmentId } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { useOpenHubLink } from "./links";

/** A `backplane://` link in a message: a thread, project, room or file of this hub. */
export function HubLink(props: {
  readonly href: string;
  readonly environmentId: EnvironmentId | null;
  readonly thread: string | null;
  readonly children: ReactNode;
}) {
  const open = useOpenHubLink(props.environmentId, props.thread);
  return (
    <a
      href={props.href}
      onClick={(event) => {
        event.preventDefault();
        open(props.href);
      }}
    >
      {props.children}
    </a>
  );
}
