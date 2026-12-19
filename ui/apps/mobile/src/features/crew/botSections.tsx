/** A bot's work on other machines, and what it remembers differently on two of them. */
import {
  BOT_WORK_REFRESH_MS,
  isJobLive,
  jobActions,
  memoryText,
  openJobs,
  type BotJob,
  type MemoryConflict,
} from "@t3tools/backplane/botWork";
import { lineValues } from "@t3tools/backplane/lines";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, useLocale } from "gt-react-native";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ListSection } from "../../components/ui/ListSection";
import { cn } from "../../lib/cn";
import { useHub } from "../settings/hub/useHub";
import { showRefusal } from "../threads/hub/refused";

function usePolled<T>(environmentId: EnvironmentId, method: string, param: string, id: string) {
  const hub = useHub(environmentId);
  const [value, setValue] = useState<T | null>(null);
  const read = useCallback(() => {
    void hub?.call<T>(method, { [param]: id }).then(setValue, () => undefined);
  }, [hub, method, param, id]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads what other machines report, while it is on screen
  useEffect(() => {
    read();
    const timer = setInterval(read, BOT_WORK_REFRESH_MS);
    return () => clearInterval(timer);
  }, [read]);
  return { hub, value, read };
}

export function BotJobs(props: { readonly environmentId: EnvironmentId; readonly bot: string }) {
  const gt = useGT();
  const { hub, value, read } = usePolled<{ readonly tasks: ReadonlyArray<BotJob> }>(
    props.environmentId,
    "bot.tasks.get",
    "bot_id",
    props.bot,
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
    <ListSection title={gt`On other machines`}>
      {jobs.map((job) => (
        <JobRow key={job.action_id} job={job} act={(action) => act(job, action)} />
      ))}
    </ListSection>
  );
}

function JobRow({ job, act }: { readonly job: BotJob; readonly act: (action: string) => void }) {
  const gt = useGT();
  const locale = useLocale();
  const title = lineValues(locale, job.title_args ?? []);
  const titles: Record<string, string> = {
    "task.title.thread.launch": gt`Start a thread in ${{ project: title.get("project") }}`,
    "task.title.thread.launch.generic": gt`Start a thread`,
    "task.title.thread.send": gt`Send a message`,
    "task.title.thread.interrupt": gt`Stop a turn`,
    "task.title.thread.update": gt`Change a thread's settings`,
    "task.title.thread.settle": gt`Settle a thread`,
    "task.title.other": gt`Run ${{ tool: title.get("tool") }}`,
  };
  const machine = lineValues(locale, job.args).get("machine");
  const states: Record<string, string> = {
    reserved: gt`Waiting to start on ${{ machine }}`,
    running: gt`Running on ${{ machine }}`,
    failed: gt`Failed on ${{ machine }}`,
    outcome_unknown: gt`${{ machine }} may have done this`,
  };
  const labels: Record<string, string> = {
    cancel: gt`Cancel`,
    request_stop: gt({ context: "verb, stops a job" })`Stop`,
    check_result: gt`Check result`,
    run_again: gt`Run again`,
  };
  const name = titles[job.title_key];
  if (name === undefined) return null;
  const actions = jobActions(job).filter((action) => labels[action]);
  return (
    <View>
      <ListRowLayout
        label={name}
        description={states[job.state]}
        leading={
          <View
            className={cn(
              "size-2 rounded-full",
              isJobLive(job)
                ? "bg-adaptive-sky-600-400"
                : job.state === "failed"
                  ? "bg-adaptive-rose-600-400"
                  : "bg-adaptive-amber-700-400",
            )}
          />
        }
      />
      {actions.length === 0 ? null : (
        <View className="flex-row flex-wrap gap-2 px-4 pb-3">
          {actions.map((action) => (
            <Button
              key={action}
              label={labels[action]!}
              size="compact"
              onPress={() => act(action)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

export function MemoryConflicts(props: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const { hub, value, read } = usePolled<{ readonly conflicts: ReadonlyArray<MemoryConflict> }>(
    props.environmentId,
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
    <ListSection title={gt`Remembered differently`}>
      {conflicts.map((conflict) => (
        <View key={conflict.key} className="gap-3 px-4 py-3">
          <Text className="font-t3-medium text-base text-foreground">{conflict.key}</Text>
          {conflict.versions.map((version) => (
            <View key={version.rn} className="flex-row items-center gap-3">
              <View className="min-w-0 flex-1 gap-0.5">
                <Text textRole="footnote" className="text-foreground-muted">
                  {version.machine.name}
                </Text>
                <Text textRole="footnote" className="text-foreground">
                  {memoryText(version.value)}
                </Text>
              </View>
              <Button
                label={gt({ context: "verb, keeps this version of a memory" })`Keep`}
                size="compact"
                onPress={() => keep(conflict.key, version.rn)}
              />
            </View>
          ))}
        </View>
      ))}
    </ListSection>
  );
}
