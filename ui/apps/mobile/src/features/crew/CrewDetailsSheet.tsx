/** Beside a bot's chat, a room or a swarm's board: who is in it, what they do, and its controls. */
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { CREW_PROJECT_ID, roomOfThread, roomThreadId } from "@t3tools/backplane/crew";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListRow } from "../../components/ui/ListRow";
import { ListSection } from "../../components/ui/ListSection";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { SheetScrollView } from "../../components/ui/SheetScrollView";
import { BotJobs, MemoryConflicts } from "./botSections";
import { CatAvatar } from "./CatAvatar";
import { SwarmSections } from "./SwarmSections";
import { useCrew } from "./useCrew";
import { useCrewActions } from "./useCrewActions";

export function CrewDetailsSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId; readonly threadId: string }>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, threadId } = route.params;
  const crew = useCrew(environmentId);
  const bot = crew.bots.find((held) => held.thread === threadId);
  const room = crew.rooms.find((held) => held.id === roomOfThread(threadId));
  const swarm = crew.swarms.find((held) => roomThreadId(held.id) === threadId);
  const bots = room?.members.flatMap((id) => crew.bots.find((held) => held.id === id) ?? []) ?? [];
  const actions = useCrewActions(environmentId, { id: threadId, projectId: CREW_PROJECT_ID }, () =>
    // Its chat is gone with it.
    navigation.dispatch(StackActions.popToTop()),
  );
  const openThread = (id: string) =>
    // In place of this sheet, so Back returns to the chat it was opened from.
    navigation.dispatch(
      StackActions.replace("Thread", { environmentId, threadId: ThreadId.make(id) }),
    );
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader
        title={bot?.name ?? room?.name ?? swarm?.name ?? gt`Crew`}
        onClose={() => navigation.goBack()}
      />
      <ScreenContent>
        <SheetScrollView className="flex-1" contentContainerClassName="gap-6 px-5 pt-2">
          {swarm ? (
            <SwarmSections
              environmentId={environmentId}
              thread={threadId}
              openThread={openThread}
            />
          ) : null}
          {bots.length > 0 ? (
            <ListSection title={gt`In this room`}>
              {bots.map((member) => (
                <ListRow
                  key={member.id}
                  label={member.name}
                  leading={
                    <CatAvatar
                      environmentId={environmentId}
                      look={member.look}
                      color={member.color}
                    />
                  }
                  onPress={() => openThread(member.thread)}
                />
              ))}
            </ListSection>
          ) : null}
          {bot ? <BotJobs environmentId={environmentId} bot={bot.id} /> : null}
          {bot?.uber ? <MemoryConflicts environmentId={environmentId} /> : null}
          {actions.length > 0 ? (
            <ListSection>
              {actions.map((action) => (
                <ListActionRow
                  key={action.id}
                  icon={action.icon}
                  label={action.title}
                  tone={action.destructive ? "danger" : "default"}
                  onPress={action.run}
                />
              ))}
            </ListSection>
          ) : null}
        </SheetScrollView>
      </ScreenContent>
    </View>
  );
}
