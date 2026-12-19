/** The newest release made of the design: its drawings and fabrication files. */
import { dayOf } from "@t3tools/backplane/hardware/model";
import { readReport, releaseFiles, type Release } from "@t3tools/backplane/hardware/report";
import type { HubConnection } from "@t3tools/backplane/hub";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { ListRow } from "../../../components/ui/ListRow";
import { ListRowLayout } from "../../../components/ui/ListRowLayout";
import { ListSection } from "../../../components/ui/ListSection";

const FIRST_FILES = 12;

export function LatestRelease(props: {
  readonly hub: HubConnection;
  readonly thread: string;
  readonly openFile: ((path: string) => void) | null;
}) {
  const gt = useGT();
  const { hub, thread, openFile } = props;
  const [release, setRelease] = useState<Release | null>(null);
  const [all, setAll] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the release once; the panel is keyed by its project
  useEffect(() => {
    let current = true;
    void readReport(hub, { thread, page: "release" }).then(
      (report) => current && setRelease(report.release ?? null),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub, thread]);
  if (release === null) return null;
  const files = releaseFiles(release);
  const made = Date.parse(release.manifest?.date ?? "");
  const notes = release.manifest?.openFabNotes ?? [];
  return (
    <View className="gap-2">
      <ListSection
        title={gt`Release ${{ tag: release.tag }}`}
        trailing={
          Number.isNaN(made) ? null : (
            <Text textRole="footnote" className="pr-2 tabular-nums text-foreground-muted">
              {dayOf(made / 1000)}
            </Text>
          )
        }
      >
        {files.slice(0, all ? undefined : FIRST_FILES).map(({ title, path }, index) => (
          <View key={path} className={index > 0 ? "border-t border-border-subtle" : undefined}>
            {openFile ? (
              <ListRow icon="doc" label={title} onPress={() => openFile(path)} />
            ) : (
              <ListRowLayout icon="doc" label={title} />
            )}
          </View>
        ))}
        {files.length > FIRST_FILES && !all ? (
          <Button
            tone="text"
            label={gt`Show all ${{ count: files.length }} files`}
            onPress={() => setAll(true)}
          />
        ) : null}
      </ListSection>
      {notes.length === 0 ? null : (
        <Text textRole="footnote" className="px-4 text-warning-foreground">
          {gt`Agree with the fab: ${{ notes: notes.join(", ") }}`}
        </Text>
      )}
    </View>
  );
}
