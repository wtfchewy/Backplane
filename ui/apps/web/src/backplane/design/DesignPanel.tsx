/** One panel about the thread's KiCad project, as the hub publishes it. */
import { useGT } from "gt-react";
import type { ComponentType } from "react";

import type { DesignPanelId } from "@t3tools/backplane/views";
import { BomPanel } from "./BomPanel";
import { ChecksPanel } from "./ChecksPanel";
import { FabPanel } from "./FabPanel";
import { LifecyclePanel } from "./LifecyclePanel";
import { PanelMessage, PanelWaiting, type DesignActions, type DesignPanelProps } from "./parts";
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

export function DesignPanel(props: {
  readonly panel: DesignPanelId;
  readonly thread: string;
  readonly act: DesignActions;
}) {
  const gt = useGT();
  const design = useDesign(props.thread);
  const value = design.panels[props.panel];
  if (value === undefined || value === null) {
    return design.error === null ? (
      <PanelWaiting text={gt`Reading the design…`} />
    ) : (
      <PanelMessage
        panel={props.panel}
        title={gt`Could not read the design`}
        text={design.error}
        failed
      />
    );
  }
  const Panel = PANELS[props.panel];
  return (
    <Panel
      key={design.project}
      thread={props.thread}
      project={design.project}
      value={value}
      act={props.act}
    />
  );
}
