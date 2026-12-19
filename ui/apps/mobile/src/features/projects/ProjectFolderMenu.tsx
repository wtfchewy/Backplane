/** What a project's heading in the thread list offers: its page, a thread or swarm in it, its path. */
import { useNavigation } from "@react-navigation/native";
import { isCrewProject } from "@t3tools/backplane/crew";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useGT } from "gt-react-native";
import type { ReactElement } from "react";
import { View } from "react-native";

import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { Menu } from "../../components/ui/Menu";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { useNewCrewItems } from "../crew/useNewCrewItems";

interface FolderAction {
  readonly id: string;
  readonly title: string;
  readonly image: AppSymbolName & string;
  readonly run: () => void;
}

function useProjectFolderActions(
  project: EnvironmentProject,
  newThread: (() => void) | undefined,
): ReadonlyArray<FolderAction> {
  const gt = useGT();
  const navigation = useNavigation();
  const crewItems = useNewCrewItems(project.environmentId);
  if (isCrewProject(project.id)) {
    return crewItems.map(({ id, title, icon, onPress }) => ({
      id,
      title,
      image: icon,
      run: onPress,
    }));
  }
  const params = { environmentId: project.environmentId, projectId: project.id };
  return [
    {
      id: "open",
      title: gt`Open project`,
      image: "folder",
      run: () => navigation.navigate("Project", params),
    },
    ...(newThread
      ? [
          {
            id: "new-thread",
            title: gt`New thread`,
            image: "square.and.pencil" as const,
            run: newThread,
          },
        ]
      : []),
    {
      id: "new-swarm",
      title: gt`New swarm`,
      image: "point.3.connected.trianglepath.dotted",
      run: () => navigation.navigate("NewSwarm", params),
    },
    {
      id: "copy-path",
      title: gt`Copy path`,
      image: "doc.on.doc",
      run: () => copyTextWithHaptic(project.workspaceRoot),
    },
    {
      id: "edit",
      title: gt`Edit project…`,
      image: "pencil",
      run: () => navigation.navigate("EditProject", params),
    },
  ];
}

/** The heading itself opens the menu when held, as the web's does on a right click. */
export function ProjectFolderMenu(props: {
  readonly project: EnvironmentProject;
  readonly title: string;
  readonly newThread: (() => void) | undefined;
  readonly tintColorClassName: string;
  readonly children: ReactElement;
}) {
  const gt = useGT();
  const actions = useProjectFolderActions(props.project, props.newThread);
  if (actions.length === 0) return props.children;
  const menu = {
    actions: actions.map(({ id, title, image }) => ({ id, title, image })),
    onPressAction: ({ nativeEvent }: { readonly nativeEvent: { readonly event: string } }) =>
      actions.find(({ id }) => id === nativeEvent.event)?.run(),
  };
  return (
    <>
      <Menu {...menu} style={{ minWidth: 0, flex: 1 }} shouldOpenOnLongPress>
        {props.children}
      </Menu>
      <Menu
        {...menu}
        accessible
        accessibilityRole="button"
        accessibilityLabel={gt`Actions for ${{ project: props.title }}`}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="h-10 w-8 items-center justify-center"
        >
          <SymbolView
            name={isCrewProject(props.project.id) ? "plus" : "ellipsis"}
            size={14}
            tintColorClassName={props.tintColorClassName}
            type="monochrome"
          />
        </View>
      </Menu>
    </>
  );
}
