/** One subagent's own timeline: what it was asked, each step it took, and how it ended. */
import { type StaticScreenProps, useNavigation } from "@react-navigation/native";
import type { HubEntry } from "@t3tools/backplane/hub";
import { type SubagentView, watchSubagent } from "@t3tools/backplane/threadPanels";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { SheetHeader } from "../../../components/ui/SheetHeader";
import { cn } from "../../../lib/cn";
import { useHub } from "../../settings/hub/useHub";
import { HubMarkdown } from "./HubMarkdown";
import { showRefusal } from "./refused";
import { SheetBody } from "./SheetBody";

type Target = {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly subagent: string;
};

export function ThreadSubagentSheet({ route }: StaticScreenProps<Target>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, threadId, subagent } = route.params;
  const hub = useHub(environmentId);
  const [view, setView] = useState<SubagentView | null | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the subagent on the hub while its sheet is open
  useEffect(
    () => hub && watchSubagent(hub, threadId, subagent, setView),
    [hub, threadId, subagent],
  );
  const about = view ? [view.state, view.took, view.meta].filter(Boolean).join(" · ") : "";
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader
        title={view?.title ?? gt`Subagent`}
        {...(about ? { subtitle: about } : {})}
        onClose={() => navigation.goBack()}
      />
      <SheetBody>
        {view === null ? (
          <Text className="pt-6 text-center text-sm text-foreground-muted">
            {gt`The hub no longer keeps this subagent's steps.`}
          </Text>
        ) : null}
        {view ? (
          <View className="gap-3">
            {view.more > 0 ? (
              <Text className="text-xs text-foreground-muted">
                {gt`${{ count: view.more }} earlier steps are not shown.`}
              </Text>
            ) : null}
            {view.entries.map((entry) => (
              <Step key={entry.id} entry={entry} environmentId={environmentId} thread={threadId} />
            ))}
          </View>
        ) : null}
        {view?.act && view.label ? (
          <Button
            label={view.label}
            tone="danger"
            fullWidth
            onPress={() =>
              void hub
                ?.call("work.act", { thread: threadId, act: view.act, value: view.value ?? "" })
                .catch(showRefusal(gt`Could not stop this`))
            }
          />
        ) : null}
      </SheetBody>
    </View>
  );
}

function Step(props: {
  readonly entry: HubEntry;
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  const { entry } = props;
  if (entry.kind === "tool") {
    const { name, summary, state } = entry.tool ?? {};
    return (
      <View className="flex-row items-baseline gap-2">
        <Text
          className={cn(
            "shrink-0 font-t3-medium text-xs",
            state === "failed" ? "text-danger-foreground" : "text-foreground",
          )}
        >
          {name}
        </Text>
        <Text numberOfLines={1} className="min-w-0 flex-1 font-mono text-xs text-foreground-muted">
          {summary || entry.text}
        </Text>
      </View>
    );
  }
  if (entry.kind === "user") {
    return (
      <View className="rounded-[20px] bg-user-bubble px-3.5 py-2.5">
        <Text selectable className="text-base text-user-bubble-foreground">
          {entry.text}
        </Text>
      </View>
    );
  }
  return (
    <HubMarkdown environmentId={props.environmentId} thread={props.thread} text={entry.text} />
  );
}
