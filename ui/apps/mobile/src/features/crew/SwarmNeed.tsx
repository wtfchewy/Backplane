import { useNavigation } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import { roomOfThread } from "@t3tools/backplane/crew";
import { actOnSwarm } from "@t3tools/backplane/swarm";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { GlassSurface } from "../../components/ui/GlassSurface";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { openSettings } from "../settings/settings-navigation";
import { showRefusal } from "../threads/hub/refused";
import { useSwarmBoard } from "./useSwarmBoard";

/** Over a swarm's composer: what it needs of the person, with the hub's own ways to settle it. */
export function SwarmNeed(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  return roomOfThread(props.thread) === null ? null : <Need {...props} />;
}

function Need({
  environmentId,
  thread,
}: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const selectDetail = useSelectWorkspaceDetail();
  const { board, read } = useSwarmBoard(environmentId, thread);
  const [busy, setBusy] = useState(false);
  const need = board?.room.need;
  if (!board || !need) return null;
  const show = (id: string) =>
    selectDetail({ name: "Thread", params: { environmentId, threadId: ThreadId.make(id) } });
  const press = (action: string, member: string) => {
    if (action === "open") return show(member);
    const hub = liveHub(environmentId);
    if (!hub) return;
    setBusy(true);
    void actOnSwarm(hub, board.room.id, action, member ? { thread: member } : {})
      .then(
        ({ open }) => {
          read();
          // The sign-in runs in a terminal on the member's thread, or is an account's own.
          if (open?.startsWith("thread:")) show(open.slice("thread:".length));
          else if (open?.startsWith("account:")) {
            openSettings(navigation, "SettingsHubPage", { environmentId, page: "accounts" });
          }
        },
        showRefusal(gt`Could not do this`),
      )
      .finally(() => setBusy(false));
  };
  // "Read board" is where this is shown.
  const actions = need.actions.filter(({ act }) => act !== "board");
  return (
    <View className="px-4 pb-3">
      <GlassSurface className="gap-3 p-4" style={{ borderRadius: 20 }}>
        <View className="flex-row items-start gap-3" accessibilityRole="alert">
          <View className="pt-0.5">
            <SymbolView name="pause" size={16} tintColorClassName="accent-warning-foreground" />
          </View>
          <Text textRole="footnote" className="min-w-0 flex-1 text-foreground">
            {need.line}
          </Text>
        </View>
        {actions.length === 0 ? null : (
          <View className="flex-row flex-wrap gap-2">
            {actions.map((button, index) => (
              <Button
                key={`${button.act}:${button.thread}`}
                label={button.label}
                size="compact"
                tone={index === 0 ? "primary" : "secondary"}
                disabled={busy}
                onPress={() => press(button.act, button.thread)}
              />
            ))}
          </View>
        )}
      </GlassSurface>
    </View>
  );
}
