/** A problem or an idea about the app: a public GitHub draft the person reviews, or work for an agent. */
import { create } from "zustand";

import type { HubConnection } from "@t3tools/backplane/hub";

export const useReportDialog = create<{ readonly open: boolean }>()(() => ({ open: false }));
export const openReportDialog = (): void => useReportDialog.setState({ open: true });
export const closeReportDialog = (): void => useReportDialog.setState({ open: false });

/** For a report too long to travel in a link: the person pastes it here. */
export const NEW_ISSUE_URL = "https://github.com/BackplaneWorks/Backplane/issues/new";

/** The system as the report names it, from the browser's platform word; nothing more of the browser is told. */
export function osFamily(platform: string): string {
  if (/iphone|ipad|ipod/iu.test(platform)) return "ios";
  if (/mac/iu.test(platform)) return "macos";
  if (/win/iu.test(platform)) return "windows";
  if (/android/iu.test(platform)) return "android";
  if (/cros/iu.test(platform)) return "chromeos";
  return /linux/iu.test(platform) ? "linux" : "";
}

export interface ReportPreview {
  readonly body: string;
  /** Opens the report as a GitHub draft; empty when it is too long for a link. */
  readonly url: string;
}

export interface ReportInput {
  readonly text: string;
  readonly details: string;
  readonly diagnostics: boolean;
}

export async function writeReport(hub: HubConnection, input: ReportInput): Promise<ReportPreview> {
  const { version } = await hub.hello;
  const diagnostics = input.diagnostics
    ? (await hub.call<{ readonly report: string }>("improvements.diagnostics", {})).report
    : "";
  return hub.call<ReportPreview>("improvements.preview", {
    text: input.text.trim(),
    details: input.details.trim(),
    os: osFamily(navigator.platform),
    version,
    diagnostics,
  });
}

/** The link for a report the person has edited. */
export const linkFor = (hub: HubConnection, body: string): Promise<ReportPreview> =>
  hub.call<ReportPreview>("improvements.preview", { body });

export interface ReportProject {
  readonly id: string;
  readonly title: string;
  /** The linked machine it is on, empty for this one. */
  readonly short: string;
}

export interface ReportProjects {
  /** The one chosen last time. */
  readonly project: string;
  readonly projects: ReadonlyArray<ReportProject>;
}

export const reportProjects = (hub: HubConnection): Promise<ReportProjects> =>
  hub.call<ReportProjects>("improvements.projects", { q: "" });

/** What the agent is asked: the person's words first, then where they came from. */
export function requestFor(
  input: Pick<ReportInput, "text" | "details">,
  from: { readonly version: string; readonly os: string },
): string {
  return [
    input.text.trim(),
    input.details.trim(),
    `Sent from Backplane's report screen (version ${from.version}${from.os ? `, ${from.os}` : ""}). Read this project's own instructions before editing, merge only as they say, and do not push unless I say so.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Starts the thread and returns its id. */
export async function askAgent(
  hub: HubConnection,
  project: ReportProject,
  input: ReportInput,
): Promise<string> {
  const { version } = await hub.hello;
  await hub.call("improvements.project", { project: project.id });
  const { thread } = await hub.call<{ readonly thread: { readonly id: string } }>("thread.create", {
    project: project.id,
    text: requestFor(input, { version, os: osFamily(navigator.platform) }),
  });
  return thread.id;
}
