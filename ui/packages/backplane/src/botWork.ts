/** What a bot does on other machines, and what it remembers differently on two of them. */
import type { HubLineArg } from "./hub.ts";

/** Another machine's work moves without a push. */
export const BOT_WORK_REFRESH_MS = 10_000;

export interface BotJob {
  readonly action_id: string;
  readonly bot_id: string;
  readonly state: string;
  readonly title_key: string;
  readonly title_args?: ReadonlyArray<HubLineArg>;
  readonly args: ReadonlyArray<HubLineArg>;
  readonly tone: string;
  readonly result_ref?: string | null;
  readonly allowed_actions: ReadonlyArray<{ readonly id: string }>;
  readonly realm?: string;
}

export interface MemoryConflict {
  readonly key: string;
  readonly versions: ReadonlyArray<{
    readonly rn: string;
    readonly machine: { readonly name: string };
    readonly value: unknown;
  }>;
}

const LIVE = new Set(["reserved", "running"]);
export const isJobLive = (job: BotJob): boolean => LIVE.has(job.state);

/** Work that is done or was cancelled says nothing the person has to act on. */
export const openJobs = (jobs: ReadonlyArray<BotJob>): ReadonlyArray<BotJob> =>
  jobs.filter((job) => job.state !== "succeeded" && job.state !== "cancelled");

/** Work that may have been done is never offered again, so it is not done twice. */
export const jobActions = (job: BotJob): ReadonlyArray<string> =>
  job.allowed_actions
    .map(({ id }) => id)
    .filter((id) => !(job.state === "outcome_unknown" && (id === "run_again" || id === "retry")));

export const memoryText = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value ?? "");
