/** The routing plan: what the agent means to route, for the person to steer and approve first. */
import type { Tone } from "@t3tools/backplane/hardware/model";
import {
  drawingOf,
  editedDrawing,
  editedLayers,
  findItem,
  isDone,
  itemTone,
  panelOf,
  shownLayers,
  stepStates,
  type PlanDrawing,
  type PlanEdit,
  type PlanEdits,
} from "@t3tools/backplane/hardware/plan";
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
import type { HubConnection } from "@t3tools/backplane/hub";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import type { AppBarMenuItem } from "../../../components/ui/AppBar.types";
import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { IconButton } from "../../../components/ui/IconButton";
import { ListSection } from "../../../components/ui/ListSection";
import { ListToggleRow } from "../../../components/ui/ListToggleRow";
import { Menu } from "../../../components/ui/Menu";
import {
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../../components/ui/menuActionItems";
import { Progress } from "../../../components/ui/Progress";
import { RowPressable } from "../../../components/ui/RowPressable";
import { cn } from "../../../lib/cn";
import { Beside, useBeside } from "../Beside";
import { CardRow, PanelList, PressNote, TONE_TEXT, type DesignPanelProps } from "./parts";
import { GroupPane, NothingPickedPane, RoutePane } from "./PlanPanes";
import { PlanMap } from "./PlanMap";
import { usePress } from "./usePress";

type Send = (method: string, params: Record<string, unknown>) => void;
export type Approve = (yes: boolean) => void;

const NO_EDITS: PlanEdits = {};

/** The plan's drawing, asked for on its own when the plan came without it. */
function useDrawing(hub: HubConnection, project: string, plan: PlanInfo): PlanDrawing {
  const [whole, setWhole] = useState<PlanDrawing | null>(null);
  const trimmed = plan.board_trimmed === true;
  const revision = plan.revision ?? 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for the drawing of each revision that came without it
  useEffect(() => {
    if (!trimmed) return;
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

type Row =
  | { readonly kind: "layer"; readonly key: string; readonly layer: PlanLayer }
  | { readonly kind: "groups"; readonly key: string }
  | {
      readonly kind: "route";
      readonly key: string;
      readonly item: PlanItem;
      readonly first: boolean;
      readonly last: boolean;
    }
  | {
      readonly kind: "group";
      readonly key: string;
      readonly placement: PlanPlacement;
      readonly first: boolean;
      readonly last: boolean;
    };

const ends = (index: number, all: ReadonlyArray<unknown>) => ({
  first: index === 0,
  last: index === all.length - 1,
});

function rowsOf(
  layers: ReadonlyArray<PlanLayer>,
  placements: ReadonlyArray<PlanPlacement>,
  hideDone: boolean,
): ReadonlyArray<Row> {
  return [
    ...layers.flatMap((layer): ReadonlyArray<Row> => {
      const items = (layer.items ?? []).filter((item) => !hideDone || !isDone(item));
      if ((layer.items?.length ?? 0) === 0) return [];
      return [
        { kind: "layer", key: `layer:${layer.layer}`, layer },
        ...items.map((item, index) => ({
          kind: "route" as const,
          key: item.id,
          item,
          ...ends(index, items),
        })),
      ];
    }),
    ...(placements.length > 0 ? [{ kind: "groups" as const, key: "groups" }] : []),
    ...placements.map((placement, index) => ({
      kind: "group" as const,
      key: `group:${placement.id}`,
      placement,
      ...ends(index, placements),
    })),
  ];
}

export const routeColor = (item: PlanItem) =>
  item.kind === "corridor"
    ? planBusColor(item.name || item.id, item.color ?? "")
    : planRailColor(item.name || item.id, item.color ?? "");

export function PlanPanel({ page, hub, project, value: plan }: DesignPanelProps<PlanInfo>) {
  const gt = useGT();
  const beside = useBeside();
  const { busy, text, failed, press } = usePress();
  const drawing = useDrawing(hub, project, plan);
  const [selected, setSelected] = useState("");
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  const [hideDone, setHideDone] = useState(false);
  const [held, setHeld] = useState({ revision: plan.revision, edits: NO_EDITS });
  // An edit is shown at once, and is the hub's own from the next revision on.
  const edits = held.revision === plan.revision ? held.edits : NO_EDITS;
  const send: Send = (method, params) =>
    press(async () => {
      try {
        await hub.call(method, { pro: project, ...params });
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
  const mapped = shownLayers(all, picked)[0] ?? "";
  const titleOf = (layer: string) => planLayerDisplayTitle(layer, copper, all) || layer;
  const seed = plan.seed === true;

  const set = (id: string, fields: PlanEdit) => {
    hold(id, fields);
    if (fields.layer) setPicked([fields.layer]);
    update([{ op: "set", id, fields }]);
  };
  const approve = (ids: ReadonlyArray<string>, yes: boolean, layer = "") =>
    send("plan.approve", { layer, ids, approve: yes });
  /** Also looks at it in KiCad, when the board is open there. */
  const select = (id: string) => {
    setSelected(id);
    const layer = findItem(layers, id)?.layer;
    if (layer) setPicked([layer]);
    if (plan.live) void hub.call("plan.focus", { pro: project, id }).catch(() => undefined);
    beside.show();
  };

  const found = findItem(layers, selected);
  const placement = shapes.placements.find((candidate) => candidate.id === selected);
  const bare = plan.empty === true && !seed && shapes.placements.length === 0;
  const renderPicked = () =>
    found ? (
      <RoutePane
        key={selected}
        item={found.item}
        layer={found.layer}
        choices={copper.length > 0 ? copper.map((c) => c.layer) : all.map((l) => l.layer)}
        titleOf={titleOf}
        note={text}
        failed={failed}
        onSet={(fields) => set(selected, fields)}
        onNote={(note) => update([{ op: "note", target: selected, text: note }])}
        approve={seed ? null : (yes) => approve([selected], yes)}
      />
    ) : placement ? (
      <GroupPane
        placement={placement}
        onSet={(fields) => set(selected, fields)}
        onDelete={() => {
          hold(selected, { deleted: true });
          setSelected("");
          update([{ op: "delete", id: selected }]);
        }}
      />
    ) : (
      <NothingPickedPane />
    );
  const layerItems: ReadonlyArray<AppBarMenuItem> = all.map(({ layer }) => ({
    id: layer,
    title: titleOf(layer),
    selected: layer === mapped,
    onPress: () => setPicked([layer]),
  }));
  return (
    <>
      <PanelList
        page={page}
        bar={{
          subtitle: plan.empty ? null : (plan.guide?.badge_label ?? null),
          menus:
            (plan.done ?? 0) > 0
              ? [
                  {
                    title: gt`More`,
                    icon: "ellipsis",
                    items: [
                      {
                        id: "hide-done",
                        title: gt`Hide what is routed`,
                        selected: hideDone,
                        onPress: () => setHideDone(!hideDone),
                      },
                    ],
                  },
                ]
              : [],
        }}
        rows={bare ? [] : rowsOf(layers, shapes.placements, hideDone)}
        keyOf={(row) => row.key}
        kindOf={(row) => row.kind}
        extra={selected}
        header={
          <>
            {plan.guide ? (
              <Guide guide={plan.guide} plan={plan} busy={busy} send={send} onInspect={select} />
            ) : null}
            <Notices plan={plan} />
            <PressNote text={text} failed={failed} />
            <ListSection>
              <ListToggleRow
                label={gt`Plan before routing`}
                description={gt`Agents propose a plan here before they route a large board, and route only what you approve.`}
                value={plan.on === true}
                disabled={busy}
                onValueChange={(on) => send("plan.enable", { on })}
              />
            </ListSection>
            {bare ? (
              <Text textRole="footnote" className="px-2 text-foreground-muted">
                {gt`Generate a plan, or ask the agent for one. You can then change, lock and approve each route, and the agent routes only what you approved.`}
              </Text>
            ) : (
              <View className="gap-3">
                {all.length > 1 ? (
                  <View className="flex-row">
                    <Menu
                      accessibilityLabel={gt`Choose a layer`}
                      actions={menuActionsFromAppBarItems(layerItems)}
                      onPressAction={({ nativeEvent }) =>
                        findAppBarMenuItem(layerItems, nativeEvent.event)?.onPress()
                      }
                    >
                      <Chip
                        icon="square.3.layers.3d"
                        label={titleOf(mapped)}
                        trailingIcon="chevron.down"
                      />
                    </Menu>
                  </View>
                ) : null}
                <PlanMap
                  label={gt`The plan on ${{ layer: titleOf(mapped) }}`}
                  drawing={shapes}
                  layer={mapped}
                  selected={selected}
                  onSelect={select}
                />
              </View>
            )}
          </>
        }
        renderRow={(row) => {
          switch (row.kind) {
            case "layer":
              return (
                <LayerHead
                  layer={row.layer}
                  title={titleOf(row.layer.layer)}
                  seed={seed}
                  approve={(yes) => approve([], yes, row.layer.layer)}
                />
              );
            case "groups":
              return (
                <Text
                  textRole="footnote"
                  className="px-2 pb-2 pt-5 font-t3-medium text-foreground-muted"
                >
                  {gt`Groups of parts`}
                </Text>
              );
            case "route":
              return (
                <CardRow first={row.first} last={row.last}>
                  <RouteRow
                    item={row.item}
                    selected={row.item.id === selected}
                    onSelect={() => select(row.item.id)}
                    approve={seed ? null : (yes) => approve([row.item.id], yes)}
                  />
                </CardRow>
              );
            case "group":
              return (
                <CardRow first={row.first} last={row.last}>
                  <PlanRow
                    color={planPlacementColor(
                      row.placement.name || row.placement.id,
                      row.placement.color ?? "",
                    )}
                    name={row.placement.name || row.placement.id}
                    locked={row.placement.locked === true}
                    selected={row.placement.id === selected}
                    state={gt`${{ count: row.placement.parts?.length ?? 0 }} parts`}
                    tone="quiet"
                    onSelect={() => select(row.placement.id)}
                  />
                </CardRow>
              );
          }
        }}
      />
      {bare ? null : (
        <Beside
          controls={beside}
          content={{ active: "picked", panes: [{ key: "picked", render: renderPicked }] }}
        />
      )}
    </>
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
  const { guide, plan, busy } = props;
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
  const button = (action: string, label: string) => (
    <Button size="compact" label={label} disabled={busy} onPress={() => run(action)} />
  );
  return (
    <View className="gap-2 px-2">
      {guide.stage > 0 ? (
        <View className="flex-row gap-4">
          {stepStates(guide.stage, guide.phase).map((step, index) => (
            <Text
              key={names[index]}
              textRole="footnote"
              className={cn(
                step === "ahead" || step === "done" ? "text-foreground-muted" : "font-t3-medium",
                step === "ahead" && "opacity-60",
                step === "blocked" && TONE_TEXT.bad,
              )}
            >
              {step === "done" ? `✓ ${names[index]}` : names[index]}
            </Text>
          ))}
        </View>
      ) : null}
      <Text textRole="headline" className="font-t3-medium">
        {guide.headline}
      </Text>
      {guide.detail ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {guide.detail}
        </Text>
      ) : null}
      {active ? (
        <View className="gap-1.5">
          <Text textRole="footnote">
            {[
              active.name || active.id,
              active.layer,
              active.total ? `${active.routed ?? 0}/${active.total}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {active.total ? <Progress value={(active.routed ?? 0) / active.total} /> : null}
        </View>
      ) : null}
      {guide.mode_note ? (
        <Text textRole="footnote" className={TONE_TEXT.warn}>
          {guide.mode_note}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {guide.primary_action && guide.primary_label ? (
          <Button
            size="compact"
            tone={guide.primary_action === "stop" ? "danger" : "primary"}
            label={guide.primary_label}
            {...(guide.primary_hint ? { accessibilityHint: guide.primary_hint } : {})}
            disabled={busy}
            onPress={() => run(guide.primary_action)}
          />
        ) : null}
        {guide.phase === "off" && plan.empty ? button("generate", gt`Preview a plan`) : null}
        {guide.phase === "blocked" && (plan.awaiting ?? 0) > 0
          ? button("approve_all", gt`Approve the rest`)
          : null}
        {offerRedo ? button("redo", gt`Generate again`) : null}
      </View>
    </View>
  );
}

function Notices({ plan }: { readonly plan: PlanInfo }) {
  const gt = useGT();
  const warnings = [
    ...(plan.asks ?? []).map((ask) =>
      [gt`The agent asks for your approval`, ask.what, ask.note].filter(Boolean).join(": "),
    ),
    ...(plan.elsewhere ?? []).map(
      (other) =>
        gt`The plan of ${{ board: other.name || other.rel || "" }} also waits for your approval.`,
    ),
  ];
  const notes = [plan.keys_note, plan.stackup_summary, ...(plan.impedances ?? [])].filter(Boolean);
  if (warnings.length + notes.length === 0) return null;
  return (
    <View className="gap-1 px-2">
      {warnings.map((line, index) => (
        <Text key={`${index}:${line}`} textRole="footnote" className={TONE_TEXT.warn}>
          {line}
        </Text>
      ))}
      {notes.map((line) => (
        <Text key={line} textRole="footnote" className="text-foreground-muted">
          {line}
        </Text>
      ))}
    </View>
  );
}

function LayerHead(props: {
  readonly layer: PlanLayer;
  readonly title: string;
  readonly seed: boolean;
  readonly approve: Approve;
}) {
  const gt = useGT();
  const items = props.layer.items ?? [];
  const waiting = !props.seed && items.some((item) => item.can_approve && !isDone(item));
  return (
    <View className="gap-1 px-2 pb-2 pt-5">
      <View className="flex-row items-baseline gap-2">
        <Text textRole="footnote" numberOfLines={1} className="shrink font-t3-medium">
          {props.title}
        </Text>
        <Text textRole="footnote" className="tabular-nums text-foreground-muted">
          {gt`${{ done: props.layer.done ?? 0 }} of ${{ total: items.length }} routed`}
        </Text>
      </View>
      {waiting && items.length > 1 ? (
        <View className="flex-row gap-2">
          <Button size="compact" label={gt`Approve layer`} onPress={() => props.approve(true)} />
          <Button size="compact" label={gt`Reject layer`} onPress={() => props.approve(false)} />
        </View>
      ) : null}
    </View>
  );
}

function PlanRow(props: {
  readonly color: string;
  readonly name: string;
  readonly locked: boolean;
  readonly selected: boolean;
  readonly quiet?: boolean;
  readonly state: string;
  readonly tone: Tone;
  readonly why?: string;
  readonly problem?: string;
  readonly onSelect: () => void;
}) {
  return (
    <RowPressable
      accessibilityRole="button"
      accessibilityLabel={[props.name, props.state, props.problem].filter(Boolean).join(", ")}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onSelect}
      className={cn("active:bg-subtle", props.selected && "bg-subtle")}
    >
      <View className="min-h-14 justify-center gap-0.5 px-4 py-3">
        <View className="flex-row items-center gap-2">
          <View className="size-3 rounded-sm" style={{ backgroundColor: props.color }} />
          <Text
            textRole="body"
            numberOfLines={1}
            className={cn("min-w-0 shrink", props.quiet && "text-foreground-muted")}
          >
            {props.name}
          </Text>
          {props.locked ? (
            <SymbolView name="lock" size={13} tintColorClassName="accent-icon-muted" />
          ) : null}
          <Text
            textRole="footnote"
            className={cn("flex-1 text-right", TONE_TEXT[props.tone])}
            numberOfLines={1}
          >
            {props.state}
          </Text>
        </View>
        {props.why ? (
          <Text textRole="footnote" numberOfLines={2} className="text-foreground-muted">
            {props.why}
          </Text>
        ) : null}
        {props.problem ? (
          <Text textRole="footnote" className={TONE_TEXT.bad}>
            {props.problem}
          </Text>
        ) : null}
      </View>
    </RowPressable>
  );
}

function RouteRow(props: {
  readonly item: PlanItem;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly approve: Approve | null;
}) {
  const gt = useGT();
  const { item, approve } = props;
  return (
    <View className="flex-row items-center">
      <View className="min-w-0 flex-1">
        <PlanRow
          color={routeColor(item)}
          name={item.name || item.id}
          locked={item.locked === true}
          selected={props.selected}
          quiet={isDone(item)}
          state={[
            item.state_label,
            item.state === "routing" && item.total ? `${item.routed ?? 0}/${item.total}` : "",
          ]
            .filter(Boolean)
            .join(" ")}
          tone={itemTone(item.state)}
          {...(item.why ? { why: item.why } : {})}
          {...(item.problem_text ? { problem: item.problem_text } : {})}
          onSelect={props.onSelect}
        />
      </View>
      {approve && item.can_approve ? (
        <IconButton
          icon="checkmark"
          accessibilityLabel={item.state === "failed" ? gt`Retry` : gt`Approve`}
          onPress={() => approve(true)}
        />
      ) : null}
      {approve && item.can_reject ? (
        <IconButton
          icon="xmark"
          tintColorClassName="accent-danger-foreground"
          accessibilityLabel={gt`Reject`}
          onPress={() => approve(false)}
        />
      ) : null}
    </View>
  );
}
