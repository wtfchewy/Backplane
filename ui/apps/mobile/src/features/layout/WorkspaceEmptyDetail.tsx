import { T, useGT } from "gt-react-native";
import { SymbolView } from "../../components/ui/AppSymbol";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { workspaceUsesColumns, type WorkspaceTab } from "./workspace/workspace-tabs-state";

export function WorkspaceEmptyDetail(props: {
  readonly tab?: WorkspaceTab | "settings";
  readonly onStartNewTask?: () => void;
}) {
  const gt = useGT();
  const settings = props.tab === "settings";
  if (props.tab !== undefined && props.tab !== "settings" && !workspaceUsesColumns(props.tab))
    return <View className="flex-1 bg-screen" />;
  return (
    <ScreenContent surface="screen">
      <View className="flex-1 items-center justify-center bg-screen px-10">
        <View className="max-w-[360px] items-center gap-3">
          <SymbolView
            name="sidebar.left"
            size={34}
            tintColorClassName="accent-icon-subtle"
            type="hierarchical"
          />
          <Text className="text-center text-xl font-t3-bold">
            {settings ? gt`Select a setting` : gt`Select a thread`}
          </Text>
          <Text className="text-center text-base text-foreground-muted">
            {settings
              ? gt`Choose a page from the sidebar.`
              : gt`Choose a thread from the list, or start a new one.`}
          </Text>
          {props.onStartNewTask && !settings ? (
            <Pressable
              accessibilityRole="button"
              className="mt-2 flex-row items-center gap-2 rounded-full bg-primary px-5 py-3 active:opacity-70"
              onPress={props.onStartNewTask}
            >
              <Text className="text-base font-t3-bold text-primary-foreground">
                <T>New thread</T>
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </ScreenContent>
  );
}
