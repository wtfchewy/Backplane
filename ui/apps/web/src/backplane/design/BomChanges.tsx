/** The parts a version of the schematic did not have, or had otherwise. */
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import type { DesignVersion } from "@t3tools/backplane/hardware/viewer";
import { PanelMessage, PanelWaiting } from "./parts";
import { readReport } from "@t3tools/backplane/hardware/report";

export function BomChanges({
  hub,
  thread,
  project,
  since,
}: {
  readonly hub: HubConnection;
  readonly thread: string;
  /** The board's `.kicad_pro`; its schematic has the same name. */
  readonly project: string;
  readonly since: DesignVersion;
}) {
  const gt = useGT();
  const [read, setRead] = useState<{ readonly text: string; readonly failed: boolean } | null>(
    null,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the comparison once; a new choice remounts this
  useEffect(() => {
    let current = true;
    const path = project.replace(/\.kicad_pro$/u, ".kicad_sch");
    void readReport(hub, { thread, page: "bom", from: since.commit, path }).then(
      ({ md = "" }) => current && setRead({ text: md, failed: false }),
      (error: unknown) => current && setRead({ text: reason(error), failed: true }),
    );
    return () => {
      current = false;
    };
  }, [hub, thread, project, since]);
  if (read === null) return <PanelWaiting text={gt`Comparing the parts…`} />;
  if (read.failed) {
    return (
      <PanelMessage panel="bom" title={gt`Could not compare the parts`} text={read.text} failed />
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3" data-workspace-focus-default tabIndex={-1}>
      <ChatMarkdown text={read.text} cwd={undefined} />
    </div>
  );
}
