/** The parts a version of the schematic did not have, or had otherwise. */
import { readReport } from "@t3tools/backplane/hardware/report";
import type { DesignVersion } from "@t3tools/backplane/hardware/viewer";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";

import { EmptyState } from "../../../components/ui/EmptyState";
import { tryOpenWebLink } from "../../../lib/openExternalUrl";
import { SelectableMarkdownText } from "../../../native/SelectableMarkdownText";
import { useMarkdownPreviewStyles } from "../../files/FileMarkdownPreview";
import { PanelWaiting } from "./parts";

export function BomChanges(props: {
  readonly hub: HubConnection;
  readonly thread: string;
  /** The board's `.kicad_pro`; its schematic has the same name. */
  readonly project: string;
  readonly since: DesignVersion;
}) {
  const gt = useGT();
  const styles = useMarkdownPreviewStyles();
  const { hub, thread, project, since } = props;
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
      <EmptyState variant="plain" title={gt`Could not compare the parts`} detail={read.text} />
    );
  }
  return (
    <SelectableMarkdownText
      markdown={read.text}
      textStyle={styles.nativeTextStyle}
      onLinkPress={(url) => void tryOpenWebLink(url)}
    />
  );
}
