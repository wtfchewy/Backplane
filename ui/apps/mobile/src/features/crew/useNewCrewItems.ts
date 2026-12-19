import { useNavigation } from "@react-navigation/native";
import { watchCrew, currentCrew } from "@t3tools/backplane/crew";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useSyncExternalStore } from "react";

import type { AppSymbolName } from "../../components/ui/AppSymbol";
import { useHubChoice } from "./useCrew";

export interface NewCrewItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: AppSymbolName & string;
  readonly onPress: () => void;
}

/** What the crew can be given, on this hub or one the form asks for. None while no hub answers. */
export function useNewCrewItems(environmentId: EnvironmentId | null): ReadonlyArray<NewCrewItem> {
  const gt = useGT();
  const navigation = useNavigation();
  const { hubs } = useHubChoice(environmentId);
  const hasBots = useSyncExternalStore(watchCrew, () =>
    hubs.some((hub) => currentCrew(hub.environmentId).bots.length > 0),
  );
  if (hubs.length === 0) return [];
  const params = environmentId === null ? {} : { environmentId };
  const room: NewCrewItem = {
    id: "crew:new-room",
    title: gt`New room`,
    description: gt`Several bots in one chat`,
    icon: "person.2",
    onPress: () => navigation.navigate("NewRoom", params),
  };
  return [
    {
      id: "crew:new-bot",
      title: gt`New bot`,
      description: gt`Keeps its own chat, memory and routines`,
      icon: "person.badge.plus",
      onPress: () => navigation.navigate("NewBot", params),
    },
    ...(hasBots ? [room] : []),
    {
      id: "crew:new-swarm",
      title: gt`New swarm`,
      description: gt`Several agents on one goal`,
      icon: "point.3.connected.trianglepath.dotted",
      onPress: () => navigation.navigate("NewSwarm", params),
    },
  ];
}
