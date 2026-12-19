import type { StaticScreenProps } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import { createRoom } from "@t3tools/backplane/crew";
import { T, useGT } from "gt-react-native";
import { useState } from "react";

import { AppText as Text } from "../../components/ui/AppText";
import { ListSection } from "../../components/ui/ListSection";
import { SelectionRow } from "../../components/ui/SelectionRow";
import { CatAvatar } from "./CatAvatar";
import { CrewField, CrewForm, HubSection, useOpenMade } from "./CrewForm";
import type { CrewRouteParams } from "./NewBotSheet";
import { useCrew, useHubChoice } from "./useCrew";

export function NewRoomSheet({ route }: StaticScreenProps<CrewRouteParams>) {
  const gt = useGT();
  const hubs = useHubChoice(route.params?.environmentId ?? null);
  const environmentId = hubs.chosen?.environmentId ?? null;
  const crew = useCrew(environmentId);
  const openMade = useOpenMade(environmentId);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  // Another hub has other bots.
  const members = picked.filter((id) => crew.bots.some((bot) => bot.id === id));
  return (
    <CrewForm
      title={gt`New room`}
      description={gt`Everyone in a room sees every message.`}
      submitLabel={gt`Create room`}
      canSubmit={name.trim().length > 0 && members.length > 0}
      submit={async () => {
        const hub = environmentId === null ? undefined : liveHub(environmentId);
        if (!hub) throw new Error(gt`This hub is not connected.`);
        return openMade(await createRoom(hub, name.trim(), members, crew));
      }}
    >
      <HubSection {...hubs} />
      <CrewField label={gt`Name`} value={name} maxLength={80} onChangeText={setName} />
      {environmentId === null || crew.bots.length === 0 ? (
        <Text className="px-2 text-sm text-foreground-muted">
          <T>A room needs a bot. Make one first.</T>
        </Text>
      ) : (
        <ListSection title={gt`Bots`}>
          {crew.bots.map((bot, index) => (
            <SelectionRow
              key={bot.id}
              role="checkbox"
              title={bot.name}
              leading={
                <CatAvatar environmentId={environmentId} look={bot.look} color={bot.color} />
              }
              selected={members.includes(bot.id)}
              isLast={index === crew.bots.length - 1}
              onPress={() =>
                setPicked(
                  members.includes(bot.id)
                    ? members.filter((id) => id !== bot.id)
                    : [...members, bot.id],
                )
              }
            />
          ))}
        </ListSection>
      )}
    </CrewForm>
  );
}
