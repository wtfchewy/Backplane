import { moodOf } from "@t3tools/backplane/cat";
import { roomThreadId } from "@t3tools/backplane/crew";
import type { ThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentId } from "@t3tools/contracts";
import { View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { CatAvatar } from "./CatAvatar";
import { useCrew } from "./useCrew";

/** In place of a project's icon: a bot's cat, or the sign of a room or a swarm. */
export function CrewRowIcon(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly status: ThreadListStatus;
  readonly size: number;
}) {
  const crew = useCrew(props.environmentId);
  const bot = crew.bots.find((held) => held.thread === props.thread);
  if (bot) {
    return (
      <CatAvatar
        environmentId={props.environmentId}
        look={bot.look}
        color={bot.color}
        mood={moodOf(props.status)}
        size={props.size}
      />
    );
  }
  const isSwarm = crew.swarms.some(({ id }) => roomThreadId(id) === props.thread);
  return (
    <View className="items-center justify-center" style={{ width: props.size, height: props.size }}>
      <SymbolView
        name={isSwarm ? "point.3.connected.trianglepath.dotted" : "person.2"}
        size={props.size * 0.85}
        tintColorClassName="accent-icon-muted"
        type="monochrome"
      />
    </View>
  );
}
