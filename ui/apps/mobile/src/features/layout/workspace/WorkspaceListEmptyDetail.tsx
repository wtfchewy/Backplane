import { useGT } from "gt-react-native";

import { AppBar } from "../../../components/ui/AppBar";
import { Toolbar } from "../../../components/ui/Toolbar";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { WorkspaceEmptyDetail } from "../WorkspaceEmptyDetail";

/**
 * The thread list's route in split view, where the list is the sidebar beside it: an empty
 * detail. It clears the list's bar and keeps only New task.
 */
export function WorkspaceListEmptyDetail(props: { readonly onStartNewTask: () => void }) {
  const gt = useGT();
  return (
    <>
      <NativeStackScreenOptions
        options={{
          title: "",
          headerTitle: "",
          unstable_headerLeftItems: () => [],
          headerSearchBarOptions: undefined,
          unstable_headerRightItems: () => [],
          unstable_headerToolbarItems: () => [],
        }}
      />
      <Toolbar placement="left">
        <Toolbar.Button
          accessibilityLabel={gt`New thread`}
          icon="square.and.pencil"
          onPress={props.onStartNewTask}
        />
      </Toolbar>
      <AppBar embedded title={gt({ context: "screen title, list of chat threads" })`Threads`} />
      <WorkspaceEmptyDetail onStartNewTask={props.onStartNewTask} />
    </>
  );
}
