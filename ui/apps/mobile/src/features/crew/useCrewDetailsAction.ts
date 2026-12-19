import { useNavigation } from "@react-navigation/native";
import { isCrewProject } from "@t3tools/backplane/crew";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { Keyboard } from "react-native";

import type { AppBarAction } from "../../components/ui/AppBar.types";

/** The header's way to a bot's, a room's or a swarm's own sheet; null for any other thread. */
export function useCrewDetailsAction(
  environmentId: EnvironmentId,
  thread: { readonly id: string; readonly projectId: string } | undefined,
): AppBarAction | null {
  const gt = useGT();
  const navigation = useNavigation();
  if (!thread || !isCrewProject(thread.projectId)) return null;
  return {
    accessibilityLabel: gt`Crew details`,
    icon: "person.2",
    separateBackground: false,
    onPress: () => {
      Keyboard.dismiss();
      navigation.navigate("CrewDetails", { environmentId, threadId: thread.id });
    },
  };
}
