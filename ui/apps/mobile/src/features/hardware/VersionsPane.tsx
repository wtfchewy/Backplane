/** Picks an earlier version of the design: a turn, a branch or tag, or a commit. */
import type { HubConnection } from "@t3tools/backplane/hub";
import { designVersions } from "@t3tools/backplane/hardware/comparison";
import type { DesignVersion } from "@t3tools/backplane/hardware/viewer";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";

import { ChoicePane } from "./panes";

/** Two branches can be at one commit. */
const keyOf = (version: DesignVersion) => `${version.kind}:${version.label}:${version.commit}`;

export function VersionsPane(props: {
  readonly hub: HubConnection;
  readonly thread: string;
  readonly title: string;
  readonly chosen: DesignVersion | null;
  readonly onChoose: (version: DesignVersion | null) => void;
}) {
  const gt = useGT();
  const { hub, thread, chosen } = props;
  const [versions, setVersions] = useState<ReadonlyArray<DesignVersion> | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the versions from the hub when the pane opens
  useEffect(() => {
    let current = true;
    void designVersions(hub, thread).then(
      (found) => current && setVersions(found),
      () => current && setVersions([]),
    );
    return () => {
      current = false;
    };
  }, [hub, thread]);
  const group = (title: string, kinds: ReadonlyArray<string>) => ({
    title,
    choices: (versions ?? [])
      .filter(({ kind }) => kinds.includes(kind))
      .map((version) => ({
        key: keyOf(version),
        label: version.label,
        selected: chosen !== null && keyOf(chosen) === keyOf(version),
        onPress: () => props.onChoose(version),
      })),
  });
  const none = {
    title: "",
    choices: [
      {
        key: "none",
        label: gt`Do not compare`,
        selected: chosen === null,
        onPress: () => props.onChoose(null),
      },
    ],
  };
  return (
    <ChoicePane
      title={props.title}
      empty={versions === null ? gt`Loading…` : gt`No earlier versions`}
      groups={
        versions?.length
          ? [
              none,
              group(gt`Turns`, ["snap"]),
              group(gt`Other versions`, ["head", "base", "branch", "tag"]),
              group(gt`Saved changes`, ["commit"]),
            ]
          : []
      }
    />
  );
}
