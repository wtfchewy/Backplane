/** One panel about the thread's KiCad project, with what its buttons do to the rest of the thread. */
import { StackActions, useNavigation } from "@react-navigation/native";
import { sendMessage } from "@t3tools/backplane/commands";
import { liveHubStore } from "@t3tools/backplane/connection";
import { askSpotlight } from "@t3tools/backplane/hardware/spotlight";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { isProjectHome, type DesignPanelId } from "@t3tools/backplane/views";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import type { ComponentType } from "react";

import * as Dialog from "../../../components/ui/Dialog";
import { scopedThreadKey } from "../../../lib/scopedEntities";
import { uuidv4 } from "../../../lib/uuid";
import {
  appendComposerDraftText,
  getComposerDraftSnapshot,
} from "../../../state/use-composer-drafts";
import { fileRoutePathSegments } from "../../files/filePath";
import type { HardwarePageProps } from "../HardwareBar";
import { BomPanel } from "./BomPanel";
import { ChecksPanel } from "./ChecksPanel";
import { FabPanel } from "./FabPanel";
import { LifecyclePanel } from "./LifecyclePanel";
import { PanelNote, type DesignActions, type DesignPanelProps } from "./parts";
import { PlanPanel } from "./PlanPanel";
import { useDesign } from "./useDesign";

/** Each reads its own value, which the hub shapes by the panel's id. */
const PANELS = {
  checks: ChecksPanel,
  bom: BomPanel,
  life: LifecyclePanel,
  fab: FabPanel,
  plan: PlanPanel,
} as unknown as Record<DesignPanelId, ComponentType<DesignPanelProps<unknown>>>;

export function DesignPage(
  props: HardwarePageProps & {
    readonly view: DesignPanelId;
    readonly environmentId: EnvironmentId;
    readonly hub: HubConnection;
    readonly thread: string;
  },
) {
  const gt = useGT();
  const { view, views, onView, environmentId, hub, thread } = props;
  const page = { environmentId, thread, view, views, onView };
  const design = useDesign(hub, thread);
  const act = useDesignActions(environmentId, thread, onView);
  const value = design.panels[view];
  if (value === undefined || value === null) {
    return design.error === null ? (
      <PanelNote page={page} waiting title={gt`Reading the design…`} />
    ) : (
      <PanelNote page={page} title={gt`Could not read the design`} text={design.error} />
    );
  }
  const Panel = PANELS[view];
  return (
    <Panel
      key={design.project}
      page={page}
      environmentId={environmentId}
      hub={hub}
      thread={thread}
      project={design.project}
      value={value}
      act={act}
    />
  );
}

function useDesignActions(
  environmentId: EnvironmentId,
  thread: string,
  onView: HardwarePageProps["onView"],
): DesignActions {
  const gt = useGT();
  const navigation = useNavigation();
  const show: DesignActions["show"] = (view, refs, box = null) => {
    askSpotlight({ thread, view, refs, box });
    onView(view);
  };
  if (isProjectHome(thread)) {
    return { show, openPanel: onView, openFile: null, tellAgent: null, draft: null };
  }
  const threadId = ThreadId.make(thread);
  const openChat = () =>
    navigation.dispatch(
      StackActions.popTo("Thread", { environmentId, threadId: thread }, { merge: true }),
    );
  return {
    show,
    openPanel: onView,
    openFile: (path) =>
      navigation.navigate("ThreadFile", {
        environmentId,
        threadId,
        path: fileRoutePathSegments(path),
      }),
    tellAgent: (text) => {
      const store = liveHubStore(environmentId);
      if (!store) return Dialog.alert(gt`Could not send this`, gt`Not connected to the hub.`);
      void sendMessage(store, thread, { id: uuidv4(), text }).then(openChat, (error: unknown) =>
        Dialog.alert(gt`Could not send this`, reason(error)),
      );
    },
    draft: (text) => {
      const key = scopedThreadKey(environmentId, threadId);
      appendComposerDraftText(key, getComposerDraftSnapshot(key).text ? `\n\n${text}` : text);
      openChat();
    },
  };
}
