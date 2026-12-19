import { useFocusEffect } from "@react-navigation/native";
import type { ProjectHome, ProjectOffer, Unpushed } from "@t3tools/backplane/projectHome";
import { reason } from "@t3tools/backplane/rpc";
import { projectHomeThread } from "@t3tools/backplane/views";
import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useState } from "react";

import { useHub } from "../settings/hub/useHub";

interface Shown {
  readonly home: ProjectHome | null;
  readonly offer: ProjectOffer["buy"];
  readonly unpushed: Unpushed | null;
  readonly readme: string;
  readonly problem: string | null;
}

const NOTHING: Shown = { home: null, offer: null, unpushed: null, readme: "", problem: null };

/** The page as the hub reads it from the project's folder, read again when it is returned to. */
export function useProjectHome(environmentId: EnvironmentId, project: string) {
  const hub = useHub(environmentId);
  const [shown, setShown] = useState(NOTHING);
  const read = useCallback(() => {
    if (!hub) return;
    const change = (part: Partial<Shown>) => setShown((now) => ({ ...now, ...part }));
    void hub.call<ProjectHome>("project.home", { project }).then(
      async (home) => {
        change({ home, problem: null });
        if (!home.readme) return change({ readme: "" });
        const file = await hub
          .call<{ readonly text?: string }>("files.load", {
            thread: projectHomeThread(project),
            path: home.readme,
          })
          .catch(() => ({ text: "" }));
        change({ readme: file.text ?? "" });
      },
      (error: unknown) => change({ problem: reason(error) }),
    );
    // A device that may not order is refused this.
    void hub.call<ProjectOffer>("thread.buy", { project }).then(
      ({ buy }) => change({ offer: buy }),
      () => change({ offer: null }),
    );
    void hub.call<{ readonly unpushed?: Unpushed }>("project.card", { project }).then(
      ({ unpushed }) => change({ unpushed: unpushed ?? null }),
      () => change({ unpushed: null }),
    );
  }, [hub, project]);
  useFocusEffect(read);
  return { hub, ...shown, read };
}
