/** What a person checks by eye before a board is made, kept in the project's `.backplane/checklist.md`. */
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import * as Dialog from "../../../components/ui/Dialog";
import { ListSection } from "../../../components/ui/ListSection";
import { RowPressable } from "../../../components/ui/RowPressable";
import { OpenRow } from "./parts";

interface Task {
  readonly text: string;
  readonly done: boolean;
  readonly group: string;
}

/** The hub runs its quick checks with the list. */
const READ_TIMEOUT_MS = 120_000;

export function Checklist({
  hub,
  thread,
}: {
  readonly hub: HubConnection;
  readonly thread: string;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState<ReadonlyArray<Task> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the list from the hub when it is opened
  useEffect(() => {
    if (!open) return;
    let current = true;
    void hub
      .call<{ readonly report: { readonly tasks: ReadonlyArray<Task> } }>(
        "review.page",
        { thread, page: "checks" },
        READ_TIMEOUT_MS,
      )
      .then(
        ({ report }) => current && setTasks(report.tasks),
        (error: unknown) => current && setProblem(reason(error)),
      );
    return () => {
      current = false;
    };
  }, [hub, open, thread]);
  const tick = (index: number) =>
    void hub
      .call<{ readonly ticked: { readonly tasks: ReadonlyArray<Task> } }>("review.tick", {
        thread,
        index,
      })
      .then(
        ({ ticked }) => setTasks(ticked.tasks),
        (error: unknown) => Dialog.alert(gt`The checklist did not change`, reason(error)),
      );
  const done = tasks?.filter((task) => task.done).length ?? 0;
  const title = gt`Checklist`;
  return (
    <ListSection>
      <OpenRow
        label={title}
        open={open}
        onToggle={() => setOpen(!open)}
        summary={
          <>
            <Text textRole="body" className="flex-1">
              {title}
            </Text>
            {tasks ? (
              <Text textRole="footnote" className="tabular-nums text-foreground-muted">
                {gt`${{ done }} of ${{ total: tasks.length }}`}
              </Text>
            ) : null}
            <SymbolView
              name={open ? "chevron.up" : "chevron.down"}
              size={14}
              tintColorClassName="accent-chevron"
            />
          </>
        }
      >
        {problem ? (
          <Text textRole="footnote" className="text-danger-foreground">
            {problem}
          </Text>
        ) : tasks === null ? (
          <AppActivityIndicator />
        ) : (
          tasks.map((task, index) => (
            <View key={`${index}:${task.text}`}>
              {task.group && task.group !== tasks[index - 1]?.group ? (
                <Text textRole="footnote" className="pb-2 pt-1 text-foreground-muted">
                  {task.group}
                </Text>
              ) : null}
              <RowPressable
                accessibilityRole="checkbox"
                accessibilityLabel={task.text}
                accessibilityState={{ checked: task.done }}
                onPress={() => tick(index)}
              >
                <View className="min-h-11 flex-row items-center gap-3">
                  <SymbolView
                    name={task.done ? "checkmark.circle.fill" : "circle"}
                    size={22}
                    tintColorClassName={task.done ? "accent-primary-text" : "accent-icon-muted"}
                  />
                  <Text textRole="body" className="min-w-0 flex-1">
                    {task.text}
                  </Text>
                </View>
              </RowPressable>
            </View>
          ))
        )}
      </OpenRow>
    </ListSection>
  );
}
