import { useNavigation } from "@react-navigation/native";
import { isCrewProject } from "@t3tools/backplane/crew";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useGT } from "gt-react-native";

import { Chip } from "../../components/ui/Chip";
import { useNewCrewItems, type NewCrewItem } from "../crew/useNewCrewItems";
import { ListFilterMenu } from "../layout/workspace/ListFilterMenu";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";

/** The chips beside the list's filters: the page of the project it shows, and what can be made. */
export function ThreadListMakeChips(props: { readonly project: EnvironmentProject | null }) {
  const gt = useGT();
  const navigation = useNavigation();
  const { themeAppearance } = useAppearancePreferences();
  const { project } = props;
  const items: ReadonlyArray<Pick<NewCrewItem, "id" | "title" | "icon" | "onPress">> = [
    {
      id: "new-project",
      title: gt`Add project`,
      icon: "folder.badge.plus",
      onPress: () => navigation.navigate("AddProject"),
    },
    ...useNewCrewItems(null),
  ];
  return (
    <>
      {project && !isCrewProject(project.id) ? (
        <Chip
          label={gt`Open project`}
          icon="folder"
          glass
          colorScheme={themeAppearance}
          onPress={() =>
            navigation.navigate("Project", {
              environmentId: project.environmentId,
              projectId: project.id,
            })
          }
        />
      ) : null}
      <ListFilterMenu
        label={gt({ context: "menu of things to make: a project, a bot, a room" })`New`}
        accessibilityLabel={gt`New project, bot, room or swarm`}
        selectionIcon="plus"
        actions={items.map(({ id, title, icon }) => ({ id, title, image: icon }))}
        onSelect={(id) => items.find((item) => item.id === id)?.onPress()}
      />
    </>
  );
}
