/** A bot's work on other machines, and what it remembers differently on two of them. */
import { useGT } from "gt-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

import {
  BOT_WORK_REFRESH_MS,
  isJobLive,
  jobActions,
  memoryText,
  openJobs,
  type BotJob,
  type MemoryConflict,
} from "@t3tools/backplane/botWork";
import type { HubConnection } from "@t3tools/backplane/hub";
import { valuesOf } from "../notices/lines";
import { useHubConnection } from "../settings/useHubSettings";
import { showRefusal } from "../threads/failed";
import { currentCrew, watchCrew } from "@t3tools/backplane/crew";

function usePolled<T>(hub: HubConnection | undefined, method: string, param: string, id: string) {
  const [value, setValue] = useState<T | null>(null);
  const read = useCallback(() => {
    if (!hub || id === "") return;
    void hub.call<T>(method, { [param]: id }).then(setValue, () => undefined);
  }, [hub, method, param, id]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads what other machines report, while it is on screen
  useEffect(() => {
    read();
    const timer = setInterval(read, BOT_WORK_REFRESH_MS);
    return () => clearInterval(timer);
  }, [read]);
  return { value, read };
}

export function BotSection({ thread }: { readonly thread: string }) {
  const crew = useSyncExternalStore(watchCrew, currentCrew);
  const bot = crew.bots.find((held) => held.thread === thread);
  if (!bot) return null;
  return (
    <>
      <Jobs bot={bot.id} />
      {bot.uber ? <Conflicts /> : null}
    </>
  );
}

function Jobs({ bot }: { readonly bot: string }) {
  const gt = useGT();
  const hub = useHubConnection();
  const { value, read } = usePolled<{ readonly tasks: ReadonlyArray<BotJob> }>(
    hub,
    "bot.tasks.get",
    "bot_id",
    bot,
  );
  const jobs = openJobs(value?.tasks ?? []);
  if (jobs.length === 0) return null;
  const act = (job: BotJob, action: string) =>
    void hub
      ?.call("bot.tasks.act", {
        realm: job.realm || "personal",
        bot_id: job.bot_id,
        action_id: job.action_id,
        action,
      })
      .then(read, showRefusal(gt`Could not do this`));
  return (
    <ThreadDetailsSection headingId="thread-details-jobs-heading" title={gt`On other machines`}>
      <ul>
        {jobs.map((job) => (
          <JobRow key={job.action_id} job={job} act={(action) => act(job, action)} />
        ))}
      </ul>
    </ThreadDetailsSection>
  );
}

function JobRow({ job, act }: { readonly job: BotJob; readonly act: (action: string) => void }) {
  const gt = useGT();
  const title = valuesOf(job.title_args ?? []);
  const titles: Record<string, string> = {
    "task.title.thread.launch": gt`Start a thread in ${{ project: title.get("project") }}`,
    "task.title.thread.launch.generic": gt`Start a thread`,
    "task.title.thread.send": gt`Send a message`,
    "task.title.thread.interrupt": gt`Stop a turn`,
    "task.title.thread.update": gt`Change a thread's settings`,
    "task.title.thread.settle": gt`Settle a thread`,
    "task.title.other": gt`Run ${{ tool: title.get("tool") }}`,
  };
  const machine = valuesOf(job.args).get("machine");
  const states: Record<string, string> = {
    reserved: gt`Waiting to start on ${{ machine }}`,
    running: gt`Running on ${{ machine }}`,
    failed: gt`Failed on ${{ machine }}`,
    outcome_unknown: gt`${{ machine }} may have done this`,
  };
  const labels: Record<string, string> = {
    cancel: gt`Cancel`,
    request_stop: gt`Stop`,
    check_result: gt`Check result`,
    run_again: gt`Run again`,
  };
  const name = titles[job.title_key];
  if (name === undefined) return null;
  return (
    <li className="flex items-center gap-2.5 px-2.5 py-1.5">
      <span
        aria-hidden
        className={cn(
          "mt-1.5 size-2 shrink-0 self-start rounded-full",
          isJobLive(job) ? "bg-info" : job.state === "failed" ? "bg-destructive" : "bg-warning",
        )}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-[13px] text-foreground/80">{name}</span>
        <span className="block truncate text-muted-foreground text-xs">{states[job.state]}</span>
      </span>
      {jobActions(job).map((action) =>
        labels[action] ? (
          <Button key={action} size="micro" variant="ghost-muted" onClick={() => act(action)}>
            {labels[action]}
          </Button>
        ) : null,
      )}
    </li>
  );
}

function Conflicts() {
  const gt = useGT();
  const hub = useHubConnection();
  const { value, read } = usePolled<{ readonly conflicts: ReadonlyArray<MemoryConflict> }>(
    hub,
    "bot.memory.conflicts",
    "uid",
    "uber",
  );
  const conflicts = value?.conflicts ?? [];
  if (conflicts.length === 0) return null;
  const keep = (key: string, rn: string) =>
    void hub
      ?.call("bot.memory.resolve", { uid: "uber", key, keep: rn })
      .then(read, showRefusal(gt`Could not keep this one`));
  return (
    <ThreadDetailsSection
      headingId="thread-details-conflicts-heading"
      title={gt`Remembered differently`}
    >
      <div className="flex flex-col gap-3 px-2.5">
        {conflicts.map((conflict) => (
          <div key={conflict.key} className="flex flex-col gap-1.5 text-xs">
            <p className="font-medium">{conflict.key}</p>
            {conflict.versions.map((version) => (
              <div key={version.rn} className="flex items-start gap-2">
                <p className="min-w-0 flex-1 break-words text-muted-foreground">
                  <span className="text-foreground/80">{version.machine.name}: </span>
                  {memoryText(version.value)}
                </p>
                {hub?.pairedBrowser ? null : (
                  <Button
                    size="micro"
                    variant="outline"
                    onClick={() => keep(conflict.key, version.rn)}
                  >{gt`Keep`}</Button>
                )}
              </div>
            ))}
            {hub?.pairedBrowser ? (
              <p className="text-muted-foreground">{gt`Decide this on your computer or phone.`}</p>
            ) : null}
          </div>
        ))}
      </div>
    </ThreadDetailsSection>
  );
}
