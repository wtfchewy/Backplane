/** The newest release made of the design: its drawings and fabrication files. */
import { useGT } from "gt-react";
import { FileIcon } from "lucide-react";
import { useEffect, useState } from "react";

import type { HubConnection } from "@t3tools/backplane/hub";
import { dayOf } from "@t3tools/backplane/hardware/model";
import { readReport, releaseFiles, type Release } from "@t3tools/backplane/hardware/report";

const FIRST_FILES = 12;

export function LatestRelease({
  hub,
  thread,
  openFile,
}: {
  readonly hub: HubConnection;
  readonly thread: string;
  readonly openFile: (path: string) => void;
}) {
  const gt = useGT();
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
    <section className="mb-4 text-sm">
      <h3 className="flex items-baseline gap-2 px-2 py-1.5">
        <span className="font-medium">{gt`Release ${{ tag: release.tag }}`}</span>
        {Number.isNaN(made) ? null : (
          <span className="text-muted-foreground text-xs">{dayOf(made / 1000)}</span>
        )}
      </h3>
      {notes.length === 0 ? null : (
        <p className="px-2 pb-1.5 text-warning-foreground text-xs">
          {gt`Agree with the fab: ${{ notes: notes.join(", ") }}`}
        </p>
      )}
      <ul>
        {files.slice(0, all ? undefined : FIRST_FILES).map(({ title, path }) => (
          <li key={path}>
            <button
              type="button"
              title={path}
              className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => openFile(path)}
            >
              <FileIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{title}</span>
            </button>
          </li>
        ))}
      </ul>
      {files.length > FIRST_FILES && !all ? (
        <button
          type="button"
          className="px-2 py-1 text-muted-foreground text-xs hover:text-foreground"
          onClick={() => setAll(true)}
        >
          {gt`Show all ${{ count: files.length }} files`}
        </button>
      ) : null}
    </section>
  );
}
