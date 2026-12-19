/** What a person can do to a bot or a room itself, from its row and from its details. */
import {
  changeLook,
  deleteBot,
  deleteRoom,
  isCrewProject,
  renameBot,
  roomOfThread,
} from "@t3tools/backplane/crew";
import { liveHub } from "@t3tools/backplane/connection";
import type { HubConnection } from "@t3tools/backplane/hub";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";

import type { AppSymbolName } from "../../components/ui/AppSymbol";
import * as Dialog from "../../components/ui/Dialog";
import { showRefusal } from "../threads/hub/refused";
import { useCrew } from "./useCrew";

export interface CrewAction {
  readonly id: string;
  readonly title: string;
  readonly icon: Extract<AppSymbolName, string>;
  readonly destructive?: boolean;
  readonly run: () => void;
}

const NAME_LIMIT = 24;

export function useCrewActions(
  environmentId: EnvironmentId,
  thread: { readonly id: string; readonly projectId: string },
  onDeleted?: () => void,
): ReadonlyArray<CrewAction> {
  const gt = useGT();
  const isCrew = isCrewProject(thread.projectId);
  const crew = useCrew(isCrew ? environmentId : null);
  if (!isCrew) return [];
  const bot = crew.bots.find((held) => held.thread === thread.id);
  const room = crew.rooms.find((held) => held.id === roomOfThread(thread.id));
  const name = (bot ?? room)?.name ?? "";
  const act = (
    refused: string,
    call: (hub: HubConnection) => Promise<unknown>,
    done?: () => void,
  ) => {
    const hub = liveHub(environmentId);
    if (!hub) {
      Dialog.alert(refused, gt`This hub is not connected.`);
      return;
    }
    void call(hub).then(done, showRefusal(refused));
  };
  const remove = (call: (hub: HubConnection) => Promise<unknown>) =>
    void Dialog.confirm({
      title: bot?.ask?.title ?? gt`Delete room "${{ name }}"?`,
      message: bot?.ask?.body ?? gt`Its messages are removed.`,
      confirmText: bot?.ask?.yes ?? gt({ context: "verb, confirm button" })`Delete`,
      destructive: true,
      onConfirm: () => act(gt`Could not delete ${{ name }}`, call, onDeleted),
    });
  const actions: Array<CrewAction> = [];
  if (bot) {
    actions.push(
      {
        id: "crew:rename",
        title: gt`Rename bot`,
        icon: "pencil",
        run: () =>
          void Dialog.prompt({
            title: gt`Rename bot`,
            message: gt`Its chat and its rooms show the new name.`,
            initialValue: bot.name,
            confirmText: gt({ context: "verb, confirm button" })`Rename`,
            onConfirm: (typed) => {
              const next = typed.trim().slice(0, NAME_LIMIT);
              if (next && next !== bot.name) {
                act(gt`Could not rename the bot`, (hub) => renameBot(hub, bot.id, next));
              }
            },
          }),
      },
      {
        id: "crew:look",
        title: gt`Different cat`,
        icon: "shuffle",
        run: () => act(gt`Could not change the cat`, (hub) => changeLook(hub, bot.id)),
      },
    );
    if (bot.delete) {
      actions.push({
        id: "crew:delete",
        title: gt`Delete bot`,
        icon: "trash",
        destructive: true,
        run: () => remove((hub) => deleteBot(hub, bot.id)),
      });
    }
  } else if (room?.delete) {
    actions.push({
      id: "crew:delete",
      title: gt`Delete room`,
      icon: "trash",
      destructive: true,
      run: () => remove((hub) => deleteRoom(hub, room.id)),
    });
  }
  return actions;
}
