/** The routing plan drawn on the board, a card per copper layer, to steer by hand. */
import { useGT } from "gt-react";
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type Ref } from "react";

import { buttonVariants } from "~/components/ui/button";

import {
  PlanFloorplannerCanvas,
  type PlanCanvasCallbacks,
  type PlanCanvasStateSnapshot,
} from "./engine/plan-canvas";

export interface PlanCanvasHandle {
  readonly fit: () => void;
}

/** The canvas moves points in what it is given while they are dragged, so it gets its own copy. */
const copyOf = (state: PlanCanvasStateSnapshot): PlanCanvasStateSnapshot => ({
  ...state,
  bands: state.bands.map((band) => ({ ...band })),
  regions: state.regions.map((region) => ({ ...region })),
  placements: state.placements?.map((placement) => ({ ...placement })) ?? [],
});

export function PlanCanvas({
  state,
  on,
  ref,
}: {
  readonly state: PlanCanvasStateSnapshot;
  readonly on: PlanCanvasCallbacks;
  readonly ref?: Ref<PlanCanvasHandle>;
}) {
  const gt = useGT();
  const host = useRef<HTMLDivElement | null>(null);
  const [canvas, setCanvas] = useState<PlanFloorplannerCanvas | null>(null);
  const call = useEffectEvent(
    <K extends keyof PlanCanvasCallbacks>(
      name: K,
      ...args: Parameters<NonNullable<PlanCanvasCallbacks[K]>>
    ) => (on[name] as ((...given: typeof args) => void) | undefined)?.(...args),
  );
  const words = {
    plan: gt`Routing plan on the board`,
    approve: gt`Approve`,
    approveLayer: gt`Approve this layer`,
    reject: gt`Reject`,
    rejectLayer: gt`Reject this layer`,
    blocked: gt`Blocked`,
    routing: gt`Routing`,
    awaiting: gt`To review`,
    routed: gt`Routed`,
    approved: gt`Approved`,
    empty: "",
    preview: gt`Preview`,
  };
  const wordsNow = useEffectEvent(() => words);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the canvas is made once its element is on the page
  useEffect(() => {
    const made = new PlanFloorplannerCanvas(
      wordsNow(),
      buttonVariants({ variant: "outline", size: "micro" }),
      {
        onSelect: (id) => call("onSelect", id),
        onFocusItem: (id) => call("onFocusItem", id),
        onCommitFields: (id, fields) => call("onCommitFields", id, fields),
        onAddOps: (ops) => call("onAddOps", ops),
        onDeleteItem: (id) => call("onDeleteItem", id),
        onCancelDrawTool: () => call("onCancelDrawTool"),
        onApproveLayer: (layer, approve) => call("onApproveLayer", layer, approve),
        onQuickApprove: (ids, approve) => call("onQuickApprove", ids, approve),
      },
    );
    host.current?.append(made.root);
    setCanvas(made);
    return () => {
      made.destroy();
      made.root.remove();
    };
  }, []);
  useEffect(() => canvas?.show(copyOf(state)), [canvas, state]);
  useImperativeHandle(ref, () => ({ fit: () => canvas?.fitAll() }), [canvas]);
  return <div ref={host} className="@container" />;
}
