/** The reports the hub writes about a design (`review.page`): what changed, and what was released. */
import type { HubConnection } from "../hub.ts";

export interface Release {
  readonly tag: string;
  /** Its folder on the hub's machine. */
  readonly dir: string;
  readonly manifest: {
    readonly commit?: string;
    readonly date?: string;
    readonly files?: ReadonlyArray<string>;
    readonly drawings?: ReadonlyArray<{ readonly title: string; readonly file: string }>;
    /** What the board leaves open, to agree with the fab. */
    readonly openFabNotes?: ReadonlyArray<string>;
  } | null;
}

interface Report {
  readonly md?: string;
  readonly err?: string;
  readonly release?: Release;
}

/** A BOM is read again from every sheet of both versions. */
const REPORT_TIMEOUT_MS = 120_000;

export async function readReport(
  hub: HubConnection,
  ask: Readonly<Record<string, string>>,
): Promise<Report> {
  const { report } = await hub.call<{ readonly report: Report }>(
    "review.page",
    ask,
    REPORT_TIMEOUT_MS,
  );
  if (report.err) throw new Error(report.err);
  return report;
}

/** A release's files, the drawings first and by their titles. */
export function releaseFiles({ manifest, dir }: Release) {
  const drawings = manifest?.drawings ?? [];
  const named = new Set(drawings.map(({ file }) => file));
  return [
    ...drawings.map(({ title, file }) => ({ title, path: `${dir}/${file}` })),
    ...(manifest?.files ?? [])
      .filter((file) => !named.has(file))
      .map((file) => ({ title: file, path: `${dir}/${file}` })),
  ];
}
