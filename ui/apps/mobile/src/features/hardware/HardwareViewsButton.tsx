import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";

import { Chip } from "../../components/ui/Chip";
import { Menu } from "../../components/ui/Menu";
import {
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../components/ui/menuActionItems";
import { useHardwareMenu } from "./useHardwareViews";

/** A menu of a thread's hardware views; nothing while its project has no hardware files. */
export function HardwareViewsButton(props: {
  readonly environmentId: EnvironmentId;
  /** A thread, or `projectHomeThread(projectId)`. */
  readonly threadId: string;
}) {
  const gt = useGT();
  const menu = useHardwareMenu(props.environmentId, props.threadId);
  if (!menu) return null;
  return (
    <Menu
      accessibilityLabel={gt`Open a hardware view`}
      actions={menuActionsFromAppBarItems(menu.items)}
      onPressAction={({ nativeEvent }) =>
        findAppBarMenuItem(menu.items, nativeEvent.event)?.onPress()
      }
    >
      <Chip icon={menu.icon} label={menu.title} trailingIcon="chevron.down" />
    </Menu>
  );
}
