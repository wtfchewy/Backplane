/** The routing plan: what the agent means to route, for the person to steer and approve first. */
import { useGT } from "gt-react";
import {
  CheckIcon,
  ChevronDownIcon,
  EllipsisIcon,
  LockIcon,
  LockOpenIcon,
  MaximizeIcon,
  PencilRulerIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "~/components/ui/menu";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "~/components/ui/number-field";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Switch } from "~/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { cn } from "~/lib/utils";

import { useLiveHub } from "../viewers/useHardwareViews";
import type { PlanCanvasStateSnapshot, PlanDrawTool } from "./engine/plan-canvas";
import {
  planAllCanvasLayers,
  planBusColor,
  planLayerDisplayTitle,
  planPlacementColor,
  planRailColor,
  type PlanGuide,
  type PlanInfo,
  type PlanItem,
  type PlanLayer,
  type PlanPlacement,
} from "@t3tools/backplane/hardware/planModel";
import { PanelFrame, PressNote, TONE_DOT, TONE_TEXT, type DesignPanelProps } from "./parts";
import {
  drawingOf,
  editedDrawing,
  editedLayers,
  findItem,
  isDone,
  itemTone,
  panelOf,
  railsOf,
  shownLayers,
  stepStates,
  withLayer,
  type PlanDrawing,
  type PlanEdit,
  type PlanEdits,
} from "@t3tools/backplane/hardware/plan";
import { PlanCanvas, type PlanCanvasHandle } from "./PlanCanvas";
import { usePress } from "./usePress";

type View = "canvas" | "both" | "list";
type Send = (method: string, params: Record<string, unknown>) => void;
interface Tool {
  readonly kind: PlanDrawTool;
  readonly rail: string;
}

const NO_EDITS: PlanEdits = {};
const NO_TOOL: Tool = { kind: "select", rail: "" };

/** The plan's drawing, asked for on its own when the plan came without it. */
function useDrawing(project: string, plan: PlanInfo): PlanDrawing {
  const hub = useLiveHub();
  const [whole, setWhole] = useState<PlanDrawing | null>(null);
  const trimmed = plan.board_trimmed === true;
  const revision = plan.revision ?? 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for the drawing of each revision that came without it
  useEffect(() => {
    if (!hub || !trimmed) return;
    let current = true;
    void hub.call("plan.get", { pro: project, board: true }).then(
      (reply) => {
        const panel = panelOf(reply);
        if (current && panel) setWhole(drawingOf(panel));
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub, project, trimmed, revision]);
  return trimmed && whole !== null ? whole : drawingOf(plan);
}

export function PlanPanel({ project, value: plan }: DesignPanelProps<PlanInfo>) {
  const gt = useGT();
  const hub = useLiveHub();
  const { busy, text, failed, press } = usePress();
  const drawing = useDrawing(project, plan);
  const canvas = useRef<PlanCanvasHandle | null>(null);
  const [view, setView] = useState<View>("both");
  const [selected, setSelected] = useState("");
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  const [tool, setTool] = useState(NO_TOOL);
  const [hideDone, setHideDone] = useState(false);
  const [held, setHeld] = useState({ revision: plan.revision, edits: NO_EDITS });
  // An edit is shown at once, and is the hub's own from the next revision on.
  const edits = held.revision === plan.revision ? held.edits : NO_EDITS;
  const send: Send = (method, params) =>
    press(async () => {
      try {
        await hub?.call(method, { pro: project, ...params });
      } catch (error) {
        setHeld({ revision: plan.revision, edits: NO_EDITS });
        throw error;
      }
      return null;
    });
  const update = (ops: ReadonlyArray<Record<string, unknown>>) =>
    send("plan.update", {
      ops,
      ...(plan.revision === undefined ? {} : { base: plan.revision }),
    });
  const hold = (id: string, edit: PlanEdit) =>
    setHeld({ revision: plan.revision, edits: { ...edits, [id]: { ...edits[id], ...edit } } });

  const shapes = editedDrawing(drawing, edits);
  const layers = editedLayers(plan.layers ?? [], edits);
  const copper = plan.copper_layers ?? [];
  const all = planAllCanvasLayers([...layers], copper);
  const shown = shownLayers(all, picked);
  const titleOf = (layer: string) => planLayerDisplayTitle(layer, copper, all) || layer;

  const set = (id: string, fields: PlanEdit) => {
    hold(id, fields);
    if (fields.layer) setPicked(withLayer(shown, fields.layer));
    update([{ op: "set", id, fields }]);
  };
  const remove = (id: string) => {
    hold(id, { deleted: true });
    setSelected("");
    update([{ op: "delete", id }]);
  };
  const approve = (ids: ReadonlyArray<string>, yes: boolean, layer = "") =>
    send("plan.approve", { layer, ids, approve: yes });
  /** Also looks at it in KiCad, when the board is open there. */
  const select = (id: string) => {
    setSelected(id);
    if (id && plan.live) void hub?.call("plan.focus", { pro: project, id }).catch(() => undefined);
  };

  const found = findItem(layers, selected);
  const placement = shapes.placements.find((candidate) => candidate.id === selected);
  const bare = plan.empty === true && !plan.seed && shapes.placements.length === 0;
  const state: PlanCanvasStateSnapshot = {
    seed: plan.seed === true,
    gridMode: "pair",
    syncZoom: true,
    shownLayers: [...shown],
    selectedId: selected,
    board: shapes.board,
    bands: [...shapes.bands],
    regions: [...shapes.regions],
    placements: [...shapes.placements],
    layers: all,
    copperLayers: copper,
    drawTool: tool.kind,
    zoneRail: tool.rail,
  };
  return (
    <PanelFrame
      title={gt`Routing plan`}
      note={plan.empty ? undefined : plan.guide?.badge_label}
      actions={
        <label
          className="flex items-center gap-2 px-1 text-muted-foreground text-xs"
          title={gt`When on, agents propose a plan here before they route a large board, and route only what you approve.`}
        >
          {gt`Plan before routing`}
          <Switch
            size="sm"
            checked={plan.on === true}
            disabled={busy}
            onCheckedChange={(on) => send("plan.enable", { on })}
          />
        </label>
      }
    >
      <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 p-3">
        {plan.guide ? (
          <Guide guide={plan.guide} plan={plan} busy={busy} send={send} onInspect={select} />
        ) : null}
        <Notices plan={plan} />
        <PressNote text={busy ? null : text} failed={failed} />
      </div>
      {bare ? (
        <p className="p-3 text-muted-foreground text-sm">
          {gt`Generate a plan, or ask the agent for one. You can then change, lock and approve each route, and the agent routes only what you approved.`}
        </p>
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/60 p-2">
            <ToggleGroup
              aria-label={gt`View`}
              value={[view]}
              onValueChange={([next]: string[]) => next && setView(next as View)}
            >
              <ToggleGroupItem value="canvas">{gt`Board`}</ToggleGroupItem>
              <ToggleGroupItem value="both">{gt`Both`}</ToggleGroupItem>
              <ToggleGroupItem value="list">{gt`List`}</ToggleGroupItem>
            </ToggleGroup>
            {view === "list" ? null : (
              <>
                <DrawMenu tool={tool} rails={railsOf(shapes.regions)} onChange={setTool} />
                {all.length > 2 ? (
                  <LayersMenu
                    layers={all}
                    shown={shown}
                    titleOf={titleOf}
                    onPick={(layer) => setPicked(withLayer(shown, layer))}
                  />
                ) : null}
                <Button
                  variant="ghost-muted"
                  size="compact"
                  className="ms-auto"
                  onClick={() => canvas.current?.fit()}
                >
                  <MaximizeIcon />
                  {gt`Fit`}
                </Button>
              </>
            )}
            {(plan.done ?? 0) > 0 ? (
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      variant="ghost-muted"
                      size="icon-sm"
                      aria-label={gt`More`}
                      className={cn(view === "list" && "ms-auto")}
                    />
                  }
                >
                  <EllipsisIcon />
                </MenuTrigger>
                <MenuPopup align="end">
                  <MenuCheckboxItem checked={hideDone} onCheckedChange={setHideDone}>
                    {gt`Hide what is routed`}
                  </MenuCheckboxItem>
                </MenuPopup>
              </Menu>
            ) : null}
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto"
            data-workspace-focus-default
            tabIndex={-1}
          >
            {view === "list" ? null : (
              <PlanCanvas
                ref={canvas}
                state={state}
                on={{
                  onSelect: setSelected,
                  onFocusItem: select,
                  onCommitFields: set,
                  onAddOps: update,
                  onDeleteItem: remove,
                  onCancelDrawTool: () => setTool(NO_TOOL),
                  onApproveLayer: (layer, yes) => approve([], yes, layer),
                  onQuickApprove: approve,
                }}
              />
            )}
            {view === "canvas" ? null : (
              <Routes
                layers={view === "both" ? layers.filter((l) => shown.includes(l.layer)) : layers}
                seed={plan.seed === true}
                hideDone={hideDone}
                selected={selected}
                titleOf={titleOf}
                approve={approve}
                onSelect={select}
              />
            )}
          </div>
          {found ? (
            <RouteInspector
              key={selected}
              item={found.item}
              layer={found.layer}
              choices={copper.length > 0 ? copper.map((c) => c.layer) : all.map((l) => l.layer)}
              titleOf={titleOf}
              onSet={(fields) => set(selected, fields)}
              onNote={(note) => update([{ op: "note", target: selected, text: note }])}
              approve={plan.seed ? null : (yes) => approve([selected], yes)}
              onClose={() => setSelected("")}
            />
          ) : placement ? (
            <GroupInspector
              placement={placement}
              onSet={(fields) => set(selected, fields)}
              onDelete={() => remove(selected)}
              onClose={() => setSelected("")}
            />
          ) : null}
        </>
      )}
    </PanelFrame>
  );
}

const CALLS: Readonly<Record<string, readonly [string, Record<string, unknown>]>> = {
  enable: ["plan.enable", { on: true }],
  generate: ["plan.seed", {}],
  use_seed: ["plan.seed", {}],
  approve_all: ["plan.approve", { layer: "", ids: [], approve: true }],
  stop: ["plan.stop", {}],
  resume: ["plan.resume", {}],
  verify: ["plan.verify", {}],
  redo: ["plan.seed", { redo: true }],
};

/** What the plan is waiting for, and the button that moves it on: both the hub's. */
function Guide(props: {
  readonly guide: PlanGuide;
  readonly plan: PlanInfo;
  readonly busy: boolean;
  readonly send: Send;
  readonly onInspect: (id: string) => void;
}) {
  const gt = useGT();
  const { guide, plan } = props;
  const names = [gt`Plan`, gt`Review`, gt`Route`, gt`Verify`];
  const active = guide.phase === "routing" ? guide.active_item : null;
  const fresh = !plan.empty && (plan.done ?? 0) === 0;
  const offerRedo =
    guide.primary_action !== "redo" &&
    (plan.seed === true || (fresh && (guide.phase === "awaiting" || guide.phase === "partial")));
  const run = (action: string) => {
    if (action === "inspect_blocker") {
      if (guide.blocker_item?.id) props.onInspect(guide.blocker_item.id);
      return;
    }
    const call = CALLS[action];
    if (call) props.send(...call);
  };
  return (
    <section aria-label={guide.headline}>
      {guide.stage > 0 ? (
        <ol className="mb-2 flex items-center gap-3 text-xs">
          {stepStates(guide.stage, guide.phase).map((step, index) => (
            <li
              key={names[index]}
              aria-current={step === "now" || step === "blocked" ? "step" : undefined}
              className={cn(
                "flex items-center gap-1",
                step === "ahead"
                  ? "text-muted-foreground/60"
                  : step === "done"
                    ? "text-muted-foreground"
                    : "font-medium",
                step === "blocked" && TONE_TEXT.bad,
              )}
            >
              {step === "done" ? <CheckIcon className="size-3" /> : null}
              {names[index]}
            </li>
          ))}
        </ol>
      ) : null}
      <h3 className="font-medium text-sm">{guide.headline}</h3>
      {guide.detail ? <p className="text-muted-foreground text-xs">{guide.detail}</p> : null}
      {active ? (
        <div className="mt-2 text-xs">
          <div className="flex justify-between gap-2">
            <span className="truncate">
              {[active.name || active.id, active.layer].filter(Boolean).join(" · ")}
            </span>
            {active.total ? (
              <span className="shrink-0 tabular-nums">
                {active.routed ?? 0}/{active.total}
              </span>
            ) : null}
          </div>
          {active.total ? <Progress done={active.routed ?? 0} total={active.total} /> : null}
        </div>
      ) : null}
      {guide.mode_note ? (
        <p className={cn("mt-1 text-xs", TONE_TEXT.warn)}>{guide.mode_note}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
        {guide.primary_action && guide.primary_label ? (
          <Button
            size="xs"
            variant={guide.primary_action === "stop" ? "destructive-outline" : "default"}
            title={guide.primary_hint || undefined}
            disabled={props.busy}
            onClick={() => run(guide.primary_action)}
          >
            {guide.primary_label}
          </Button>
        ) : null}
        {guide.phase === "off" && plan.empty ? (
          <Button
            size="xs"
            variant="outline"
            disabled={props.busy}
            onClick={() => run("generate")}
          >{gt`Preview a plan`}</Button>
        ) : null}
        {guide.phase === "blocked" && (plan.awaiting ?? 0) > 0 ? (
          <Button
            size="xs"
            variant="outline"
            disabled={props.busy}
            onClick={() => run("approve_all")}
          >{gt`Approve the rest`}</Button>
        ) : null}
        {offerRedo ? (
          <Button
            size="xs"
            variant="outline"
            title={gt`Makes the plan again. What you locked or approved stays.`}
            disabled={props.busy}
            onClick={() => run("redo")}
          >{gt`Generate again`}</Button>
        ) : null}
      </div>
    </section>
  );
}

function Progress({ done, total }: { readonly done: number; readonly total: number }) {
  return (
    <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full rounded-full bg-primary"
        style={{ width: `${Math.min(100, Math.round((done / total) * 100))}%` }}
      />
    </div>
  );
}

function Notices({ plan }: { readonly plan: PlanInfo }) {
  const gt = useGT();
  const asks = plan.asks ?? [];
  const stackup = [plan.stackup_summary, ...(plan.impedances ?? [])].filter(Boolean);
  return (
    <div className="flex flex-col gap-1 text-xs empty:hidden">
      {asks.map((ask, index) => (
        <p key={ask.id || index} className={TONE_TEXT.warn}>
          {[gt`The agent asks for your approval`, ask.what, ask.note].filter(Boolean).join(": ")}
        </p>
      ))}
      {(plan.elsewhere ?? []).map((other) => (
        <p key={other.pcb || other.rel} className={TONE_TEXT.warn}>
          {gt`The plan of ${{ board: other.name || other.rel || "" }} also waits for your approval.`}
        </p>
      ))}
      {plan.keys_note ? <p className="text-muted-foreground">{plan.keys_note}</p> : null}
      {stackup.length > 0 ? (
        <details className="text-muted-foreground">
          <summary className="cursor-pointer">{gt`Stackup`}</summary>
          {stackup.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </details>
      ) : null}
    </div>
  );
}

function DrawMenu(props: {
  readonly tool: Tool;
  readonly rails: ReadonlyArray<string>;
  readonly onChange: (tool: Tool) => void;
}) {
  const gt = useGT();
  const { tool } = props;
  if (tool.kind !== "select") {
    return (
      <Button variant="secondary" size="compact" onClick={() => props.onChange(NO_TOOL)}>
        {tool.kind === "group"
          ? gt`Drag around the parts`
          : gt`Drag out the ${{ rail: tool.rail }} zone`}
        <XIcon />
      </Button>
    );
  }
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost-muted" size="compact" />}>
        <PencilRulerIcon />
        {gt`Draw`}
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuItem onClick={() => props.onChange({ kind: "group", rail: "" })}>
          {gt`Group of parts`}
        </MenuItem>
        <MenuGroup>
          <MenuGroupLabel>{gt`Power zone`}</MenuGroupLabel>
          {props.rails.map((rail) => (
            <MenuItem key={rail} onClick={() => props.onChange({ kind: "zone", rail })}>
              {rail}
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

function LayersMenu(props: {
  readonly layers: ReadonlyArray<PlanLayer>;
  readonly shown: ReadonlyArray<string>;
  readonly titleOf: (layer: string) => string;
  readonly onPick: (layer: string) => void;
}) {
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost-muted" size="compact" className="min-w-0" />}>
        <span className="truncate">{props.shown.map(props.titleOf).join(", ")}</span>
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        {props.layers.map(({ layer }) => (
          <MenuCheckboxItem
            key={layer}
            checked={props.shown.includes(layer)}
            onCheckedChange={() => props.onPick(layer)}
          >
            {props.titleOf(layer)}
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

function Routes(props: {
  readonly layers: ReadonlyArray<PlanLayer>;
  readonly seed: boolean;
  readonly hideDone: boolean;
  readonly selected: string;
  readonly titleOf: (layer: string) => string;
  readonly approve: (ids: ReadonlyArray<string>, yes: boolean, layer?: string) => void;
  readonly onSelect: (id: string) => void;
}) {
  const gt = useGT();
  const filled = props.layers.filter((layer) => (layer.items?.length ?? 0) > 0);
  if (filled.length === 0) {
    return (
      <p className="p-3 text-muted-foreground text-sm">{gt`Nothing is planned on these layers.`}</p>
    );
  }
  return (
    <div className="p-2">
      {filled.map((layer) => {
        const items = layer.items ?? [];
        const waiting = !props.seed && items.some((item) => item.can_approve && !isDone(item));
        return (
          <section key={layer.layer} className="mb-3">
            <div className="flex min-h-6 items-center gap-2 px-2 text-xs">
              <h3 className="min-w-0 truncate font-medium text-foreground/80">
                {props.titleOf(layer.layer)}
              </h3>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {gt`${{ done: layer.done ?? 0 }} of ${{ total: items.length }} routed`}
              </span>
              {waiting && items.length > 1 ? (
                <span className="ms-auto flex shrink-0 gap-1">
                  <Button
                    variant="ghost-muted"
                    size="micro"
                    onClick={() => props.approve([], true, layer.layer)}
                  >{gt`Approve layer`}</Button>
                  <Button
                    variant="ghost-muted"
                    size="micro"
                    onClick={() => props.approve([], false, layer.layer)}
                  >{gt`Reject layer`}</Button>
                </span>
              ) : null}
            </div>
            <ul>
              {items
                .filter((item) => !props.hideDone || !isDone(item))
                .map((item) => (
                  <RouteRow
                    key={item.id}
                    item={item}
                    selected={item.id === props.selected}
                    onSelect={() => props.onSelect(item.id)}
                    approve={props.seed ? null : (yes) => props.approve([item.id], yes)}
                  />
                ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function RouteRow(props: {
  readonly item: PlanItem;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly approve: ((yes: boolean) => void) | null;
}) {
  const { item } = props;
  const tone = itemTone(item.state);
  return (
    <li
      className={cn(
        "flex items-start gap-2 rounded-lg pe-2 hover:bg-accent",
        props.selected && "bg-accent",
      )}
    >
      <button
        type="button"
        aria-pressed={props.selected}
        onClick={props.onSelect}
        className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-center gap-2">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-xs"
            style={{ background: colorOf(item) }}
          />
          <span className={cn("truncate", isDone(item) && "text-muted-foreground")}>
            {item.name || item.id}
          </span>
          {item.locked ? <LockIcon className="size-3 shrink-0 text-muted-foreground" /> : null}
          <span className={cn("ms-auto shrink-0 text-xs", TONE_TEXT[tone])}>
            {item.state_label}
          </span>
        </span>
        {item.why ? (
          <span className="block truncate ps-4 text-muted-foreground text-xs">{item.why}</span>
        ) : null}
        {item.problem_text ? (
          <span className={cn("block ps-4 text-xs", TONE_TEXT.bad)}>{item.problem_text}</span>
        ) : null}
        {item.state === "routing" && item.total ? (
          <Progress done={item.routed ?? 0} total={item.total} />
        ) : null}
      </button>
      {props.approve ? <Decide item={item} approve={props.approve} /> : null}
    </li>
  );
}

const colorOf = (item: PlanItem) =>
  item.kind === "corridor"
    ? planBusColor(item.name || item.id, item.color ?? "")
    : planRailColor(item.name || item.id, item.color ?? "");

/** The buttons the hub says an item can take. */
function Decide(props: { readonly item: PlanItem; readonly approve: (yes: boolean) => void }) {
  const gt = useGT();
  const { item } = props;
  const yes = item.state === "failed" ? gt`Retry` : gt`Approve`;
  const no = gt`Reject`;
  if (!item.can_approve && !item.can_reject) return null;
  return (
    <span className="flex shrink-0 items-center gap-0.5 py-1">
      {item.can_approve ? (
        <SharedTooltipTrigger
          label={yes}
          render={
            <Button
              variant="ghost-muted"
              size="icon-xs"
              aria-label={yes}
              onClick={() => props.approve(true)}
            >
              <CheckIcon />
            </Button>
          }
        />
      ) : null}
      {item.can_reject ? (
        <SharedTooltipTrigger
          label={no}
          render={
            <Button
              variant="ghost-destructive"
              size="icon-xs"
              aria-label={no}
              onClick={() => props.approve(false)}
            >
              <XIcon />
            </Button>
          }
        />
      ) : null}
    </span>
  );
}

function InspectorHead(props: {
  readonly color: string;
  readonly name: string;
  readonly note: string;
  readonly locked: boolean;
  readonly onLock: () => void;
  readonly onClose: () => void;
  readonly children?: React.ReactNode;
}) {
  const gt = useGT();
  const lock = props.locked ? gt`Unlock` : gt`Lock, so agents leave it as it is`;
  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-xs"
        style={{ background: props.color }}
      />
      <h3 className="truncate font-medium text-sm">{props.name}</h3>
      <span className="min-w-0 truncate text-muted-foreground text-xs">{props.note}</span>
      <span className="ms-auto flex shrink-0 items-center gap-0.5">
        {props.children}
        <SharedTooltipTrigger
          label={lock}
          render={
            <Button
              variant="ghost-muted"
              size="icon-xs"
              aria-label={lock}
              aria-pressed={props.locked}
              onClick={props.onLock}
            >
              {props.locked ? <LockIcon /> : <LockOpenIcon />}
            </Button>
          }
        />
        <Button variant="ghost-muted" size="icon-xs" aria-label={gt`Close`} onClick={props.onClose}>
          <XIcon />
        </Button>
      </span>
    </div>
  );
}

function RouteInspector(props: {
  readonly item: PlanItem;
  readonly layer: string;
  readonly choices: ReadonlyArray<string>;
  readonly titleOf: (layer: string) => string;
  readonly onSet: (fields: PlanEdit) => void;
  readonly onNote: (note: string) => void;
  readonly approve: ((yes: boolean) => void) | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { item } = props;
  const [note, setNote] = useState("");
  const own = item.locked === true || item.edited === true;
  return (
    <section
      aria-label={item.name || item.id}
      className="flex shrink-0 flex-col gap-2 border-t border-border/60 p-3"
    >
      <InspectorHead
        color={colorOf(item)}
        name={item.name || item.id}
        note={[item.state_label, item.impedance].filter(Boolean).join(" · ")}
        locked={item.locked === true}
        onLock={() => props.onSet({ locked: !item.locked })}
        onClose={props.onClose}
      >
        {props.approve ? <Decide item={item} approve={props.approve} /> : null}
      </InspectorHead>
      {item.problem_text ? (
        <p className={cn("text-xs", TONE_TEXT.bad)}>{item.problem_text}</p>
      ) : null}
      {item.why ? <p className="text-muted-foreground text-xs">{item.why}</p> : null}
      {item.locked ? null : (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {item.kind === "corridor" ? (
            <NumberField
              key={item.width ?? ""}
              size="sm"
              className="w-32"
              defaultValue={item.width ?? 1.5}
              min={0.15}
              max={25}
              step={0.25}
              format={{ style: "unit", unit: "millimeter", maximumFractionDigits: 2 }}
              onValueCommitted={(width) => {
                if (width !== null && width !== item.width) props.onSet({ width });
              }}
            >
              <NumberFieldGroup>
                <NumberFieldDecrement />
                <NumberFieldInput aria-label={gt`Width`} />
                <NumberFieldIncrement />
              </NumberFieldGroup>
            </NumberField>
          ) : null}
          <Menu>
            <MenuTrigger render={<Button variant="outline" size="xs" />}>
              {props.titleOf(props.layer)}
              <ChevronDownIcon />
            </MenuTrigger>
            <MenuPopup align="start">
              <MenuRadioGroup
                value={props.layer}
                onValueChange={(layer: string) => {
                  if (layer !== props.layer) props.onSet({ layer });
                }}
              >
                {props.choices.map((layer) => (
                  <MenuRadioItem key={layer} value={layer}>
                    {props.titleOf(layer)}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>
        </div>
      )}
      {(item.notes ?? []).map((line) => (
        <p key={line} className="text-xs">
          {line}
        </p>
      ))}
      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (note.trim() === "") return;
          props.onNote(note.trim());
          setNote("");
        }}
      >
        <Input
          size="sm"
          aria-label={gt`Note for the agent`}
          placeholder={gt`Note for the agent`}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        <Button type="submit" variant="outline" size="sm" disabled={note.trim() === ""}>
          {gt`Add`}
        </Button>
      </form>
      {own ? (
        <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
          <span aria-hidden className={cn("size-1.5 rounded-full", TONE_DOT.ok)} />
          {gt`Agents keep what you changed or locked.`}
        </p>
      ) : null}
    </section>
  );
}

function GroupInspector(props: {
  readonly placement: PlanPlacement;
  readonly onSet: (fields: PlanEdit) => void;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { placement } = props;
  const parts = placement.parts ?? [];
  const name = placement.name || placement.id;
  const remove = gt`Delete this group`;
  return (
    <section
      aria-label={name}
      className="flex shrink-0 flex-col gap-1 border-t border-border/60 p-3"
    >
      <InspectorHead
        color={planPlacementColor(name, placement.color ?? "")}
        name={name}
        note={gt`${{ count: parts.length }} parts`}
        locked={placement.locked === true}
        onLock={() => props.onSet({ locked: !placement.locked })}
        onClose={props.onClose}
      >
        {placement.locked ? null : (
          <SharedTooltipTrigger
            label={remove}
            render={
              <Button
                variant="ghost-destructive"
                size="icon-xs"
                aria-label={remove}
                onClick={props.onDelete}
              >
                <Trash2Icon />
              </Button>
            }
          />
        )}
      </InspectorHead>
      <p className="break-words text-muted-foreground text-xs">{parts.join(", ")}</p>
      {placement.locked ? null : (
        <p className="text-muted-foreground text-xs">
          {gt`Drag it to move it, or a corner to resize it.`}
        </p>
      )}
    </section>
  );
}
