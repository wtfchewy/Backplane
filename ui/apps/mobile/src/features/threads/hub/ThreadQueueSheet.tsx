/** Messages that have not been sent yet: what a Stop left held, and what is on its way elsewhere. */
import { type StaticScreenProps, useNavigation } from "@react-navigation/native";
import { pressQueue, type QueueButton, type ThreadQueue } from "@t3tools/backplane/threadPanels";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Chip } from "../../../components/ui/Chip";
import { SheetHeader } from "../../../components/ui/SheetHeader";
import { scopedThreadKey } from "../../../lib/scopedEntities";
import { getComposerDraftSnapshot, setComposerDraftText } from "../../../state/use-composer-drafts";
import { useEnvironmentScope } from "../../../state/session";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { showRefusal } from "./refused";
import { SheetBody } from "./SheetBody";
import { useThreadPanel } from "./useThreadPanel";

const useThreadQueue = (environmentId: EnvironmentId, thread: string | null) =>
  useThreadPanel<ThreadQueue>("thread.queue", environmentId, thread);

export const useThreadQueuedCount = (environmentId: EnvironmentId, thread: string | null): number =>
  useThreadQueue(environmentId, thread).value?.rows.length ?? 0;

export function ThreadQueueSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId; readonly threadId: ThreadId }>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, threadId } = route.params;
  const { hub, value, refresh } = useThreadQueue(environmentId, threadId);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const [busy, setBusy] = useState(false);
  const empty = value !== null && value.rows.length === 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes the sheet once the hub has sent or dropped the last message
  useEffect(() => {
    if (empty) navigation.goBack();
  }, [empty, navigation]);
  const press = (button: QueueButton) => {
    if (!hub || busy) return;
    setBusy(true);
    void pressQueue(hub, threadId, button)
      .then(
        (text) => {
          if (!text) return refresh();
          const draft = scopedThreadKey(environmentId, threadId);
          const held = getComposerDraftSnapshot(draft).text;
          setComposerDraftText(draft, held.trim() ? `${held.trimEnd()}\n\n${text}` : text);
          navigation.goBack();
        },
        showRefusal(gt`The queue did not change`),
      )
      .finally(() => setBusy(false));
  };
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader title={gt`Waiting to be sent`} onClose={() => navigation.goBack()} />
      <SheetBody>
        {value?.rows.map((row) => (
          <View key={row.msg} className="gap-2 rounded-[20px] border border-border p-4">
            <Text className="text-xs text-foreground-muted">{row.tag}</Text>
            <Text selectable numberOfLines={12} className="text-base text-foreground">
              {row.text}
            </Text>
            {row.buttons.length > 0 ? (
              <View className="flex-row flex-wrap gap-2 pt-1">
                {row.buttons.map((button) => (
                  <Chip
                    key={button.action}
                    label={button.label}
                    disabled={busy || !canOperate}
                    onPress={() => press(button)}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ))}
        {value?.more ? (
          <Text className="text-center text-sm text-foreground-muted">{value.more}</Text>
        ) : null}
      </SheetBody>
    </View>
  );
}
