/** What the hub lets a person do to a message that was sent: undo what it did, or delete it. */
import { canDelete } from "@t3tools/backplane/entries";
import { roomOfThread } from "@t3tools/backplane/crew";
import { RESTORE_TIMEOUT_MS } from "@t3tools/backplane/threadPanels";
import type { EnvironmentId } from "@t3tools/contracts";
import type { MenuAction } from "@react-native-menu/menu";
import * as Haptics from "expo-haptics";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, type ColorValue } from "react-native";

import { AppActivityIndicator } from "../../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../../components/ui/AppSymbol";
import * as Dialog from "../../../components/ui/Dialog";
import { Menu } from "../../../components/ui/Menu";
import { useHub } from "../../settings/hub/useHub";
import { showRefusal } from "./refused";
import { useHubEntry } from "./useHubEntry";

export function MessageMenu(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly message: string;
  readonly tintColor: ColorValue;
}) {
  const gt = useGT();
  const { environmentId, thread, message } = props;
  const hub = useHub(environmentId);
  const entry = useHubEntry(environmentId, thread, message);
  const [running, setRunning] = useState(false);
  const room = roomOfThread(thread);
  const point = hub?.pairedBrowser ? undefined : entry?.restore;
  const deletes = hub?.has("delete") === true && canDelete(room ?? thread, entry);
  if (!hub || (!point && !deletes)) return null;

  const run = (call: Promise<unknown>, refused: string, done?: () => void) => {
    setRunning(true);
    void call.then(done, showRefusal(refused)).finally(() => setRunning(false));
  };
  const restore = () => {
    if (!point) return;
    void Dialog.confirm({
      title: gt`Restore the files to before this message?`,
      message: point.info,
      confirmText: gt({ context: "verb, confirm button" })`Restore`,
      destructive: true,
      onConfirm: () =>
        run(
          hub.call(
            "thread.restore",
            { thread, turn: point.turn, commit: point.commit },
            RESTORE_TIMEOUT_MS,
          ),
          gt`Could not restore the files`,
          () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
        ),
    });
  };
  const remove = () =>
    void Dialog.confirm({
      title: gt`Delete this message?`,
      message: gt`This can't be undone.`,
      confirmText: gt({ context: "verb, confirm button" })`Delete`,
      destructive: true,
      onConfirm: () =>
        run(
          room === null
            ? hub.call("message.delete", { thread, id: message })
            : hub.call("room.post.delete", { room, id: message }),
          gt`Could not delete the message`,
        ),
    });
  const actions: Array<MenuAction> = [];
  if (point) {
    actions.push({
      id: "restore",
      title: gt`Restore files to before this`,
      image: "clock.arrow.circlepath",
    });
  }
  if (deletes) {
    actions.push({
      id: "delete",
      title: gt`Delete message`,
      image: "trash",
      attributes: { destructive: true },
    });
  }
  return (
    <Menu
      actions={actions}
      onPressAction={({ nativeEvent }) => (nativeEvent.event === "restore" ? restore() : remove())}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`More message actions`}
        disabled={running}
        hitSlop={8}
        className="size-7 items-center justify-center active:opacity-50"
      >
        {running ? (
          <AppActivityIndicator size="small" />
        ) : (
          <SymbolView name="ellipsis" size={14} tintColor={props.tintColor} type="monochrome" />
        )}
      </Pressable>
    </Menu>
  );
}
