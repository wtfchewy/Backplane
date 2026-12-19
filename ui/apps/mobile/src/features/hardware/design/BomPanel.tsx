/** The project's parts: what each line is, whether the fab has it, and edits back to the schematic. */
import {
  describeLine,
  dollars,
  fabNumberOf,
  findLines,
  needsBackplaneKicad,
  needsWork,
  packageOf,
  refsText,
  shortCount,
  type BomEditReply,
  type BomLine,
  type BomStock,
  type BomValue,
  type FabPart,
  type Tone,
} from "@t3tools/backplane/hardware/model";
import type { DesignVersion } from "@t3tools/backplane/hardware/viewer";
import type { HubConnection } from "@t3tools/backplane/hub";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import type { AppBarMenuItem } from "../../../components/ui/AppBar.types";
import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { ListToggleRow } from "../../../components/ui/ListToggleRow";
import { Menu } from "../../../components/ui/Menu";
import {
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../../components/ui/menuActionItems";
import { SegmentedControl } from "../../../components/ui/SegmentedControl";
import { copyTextWithHaptic } from "../../../lib/copyTextWithHaptic";
import { tryOpenExternalUrl } from "../../../lib/openExternalUrl";
import { Beside, useBeside } from "../Beside";
import { VersionsPane } from "../VersionsPane";
import { BomChanges } from "./BomChanges";
import {
  CardRow,
  Fact,
  FieldEditor,
  Figures,
  OpenRow,
  PanelList,
  PressNote,
  TONE_TEXT,
  type DesignActions,
  type DesignPanelProps,
} from "./parts";
import { PartSearch } from "./PartSearch";
import { usePress } from "./usePress";

const EDIT_TIMEOUT_MS = 120_000;
const NO_LINES: ReadonlyArray<BomLine> = [];

const stockTone = (stock: BomStock): Tone =>
  stock.status === "out"
    ? "bad"
    : stock.status === "low"
      ? "warn"
      : stock.status === "in"
        ? "ok"
        : "quiet";

export function BomPanel({ page, hub, thread, project, value, act }: DesignPanelProps<BomValue>) {
  const gt = useGT();
  const beside = useBeside();
  const recheck = usePress();
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<"all" | "work">("all");
  const [picked, setPicked] = useState<string | null>(null);
  const [since, setSince] = useState<DesignVersion | null>(null);
  const lines = value.lines ?? NO_LINES;
  const shown = since
    ? NO_LINES
    : findLines(only === "work" ? lines.filter(needsWork) : lines, query);
  const items: ReadonlyArray<AppBarMenuItem> = [
    ...((value.lookups ?? 0) > 0 && !since
      ? [
          {
            id: "stock",
            title: gt`Check stock`,
            icon: "arrow.clockwise",
            disabled: recheck.busy,
            onPress: () =>
              recheck.press(async () => {
                await hub.call("mgmt.bom.recheck", { project }, EDIT_TIMEOUT_MS);
                return null;
              }),
          },
        ]
      : []),
    {
      id: "since",
      title: gt`Changes since a version`,
      icon: "clock.arrow.circlepath",
      onPress: beside.show,
    },
  ];
  return (
    <>
      <PanelList
        page={page}
        bar={{
          subtitle: value.source === "kicad" ? gt`Live from KiCad` : gt`From the saved schematic`,
          menus: [{ title: gt`More`, icon: "ellipsis", items }],
          ...(since
            ? {}
            : {
                search: {
                  value: query,
                  onChangeText: setQuery,
                  placeholder: gt`Find a part`,
                },
              }),
        }}
        rows={shown}
        keyOf={(line) => line.id}
        extra={picked}
        header={
          since ? (
            <>
              <View className="flex-row">
                <Chip
                  label={gt`Changes since ${{ version: since.label }}`}
                  accessibilityLabel={gt`Stop comparing`}
                  trailingIcon="xmark"
                  onPress={() => setSince(null)}
                />
              </View>
              <BomChanges
                key={`${since.kind}:${since.commit}`}
                hub={hub}
                thread={thread}
                project={project}
                since={since}
              />
            </>
          ) : (
            <>
              <BomFigures value={value} />
              <SegmentedControl
                role="button"
                options={[
                  { value: "all", label: gt`All lines` },
                  { value: "work", label: gt`Needs a part` },
                ]}
                selected={only}
                onSelect={setOnly}
              />
              {value.paused ? (
                <Text textRole="footnote" className="px-2 text-foreground-muted">
                  {gt`Stock check paused`}
                </Text>
              ) : null}
              <PressNote
                text={recheck.busy ? gt`Checking stock…` : recheck.text}
                failed={recheck.failed}
              />
            </>
          )
        }
        footer={since ? null : <BomFoot value={value} shown={shown.length} />}
        renderRow={(line, index) => (
          <CardRow first={index === 0} last={index === shown.length - 1}>
            <LineRow
              line={line}
              open={line.id === picked}
              onToggle={() => setPicked(line.id === picked ? null : line.id)}
              hub={hub}
              project={project}
              boards={value.boards ?? 1}
              act={act}
            />
          </CardRow>
        )}
      />
      <Beside
        controls={beside}
        content={{
          active: "versions",
          panes: [
            {
              key: "versions",
              render: () => (
                <VersionsPane
                  hub={hub}
                  thread={thread}
                  title={gt`Changes since`}
                  chosen={since}
                  onChoose={setSince}
                />
              ),
            },
          ],
        }}
      />
    </>
  );
}

function BomFoot({ value, shown }: { readonly value: BomValue; readonly shown: number }) {
  const gt = useGT();
  const count = value.more ?? 0;
  return (
    <View className="gap-2 px-2 pt-4">
      {shown === 0 ? (
        <EmptyState
          variant="plain"
          title={
            (value.lines?.length ?? 0) === 0
              ? gt`The schematic has no parts yet`
              : gt`No line matches`
          }
          detail=""
        />
      ) : count > 0 ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {gt`${{ count }} more lines are not shown`}
        </Text>
      ) : null}
      {value.stock_note ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {value.stock_note}
        </Text>
      ) : null}
    </View>
  );
}

function BomFigures({ value }: { readonly value: BomValue }) {
  const gt = useGT();
  const ready = value.readiness;
  const fees = ready?.extended_fee_est ?? 0;
  const priced = value.priced ?? 0;
  const partial = priced < (value.lookups ?? 0);
  return (
    <Figures
      items={[
        { label: gt`Parts`, value: String(value.parts ?? 0) },
        { label: gt`Lines`, value: String(value.lines?.length ?? 0) },
        ...(ready
          ? [
              {
                label: gt`In stock`,
                value: `${ready.in_stock ?? 0}/${ready.total ?? 0}`,
                tone: ready.ready ? ("ok" as const) : ("warn" as const),
              },
            ]
          : []),
        ...(priced > 0 && value.cost !== undefined
          ? [
              {
                label: gt`Parts for one board`,
                value: `${partial ? "≥ " : ""}${dollars(value.cost)}`,
              },
            ]
          : []),
        ...(fees > 0 ? [{ label: gt`Extended part fees`, value: dollars(fees) }] : []),
      ]}
    />
  );
}

interface LineProps {
  readonly line: BomLine;
  readonly hub: HubConnection;
  readonly project: string;
  readonly boards: number;
  readonly act: DesignActions;
}

function LineRow(props: LineProps & { readonly open: boolean; readonly onToggle: () => void }) {
  const { line } = props;
  const stock = useStockWords(line);
  const refs = refsText(line.refs);
  return (
    <OpenRow
      label={[refs, line.value, stock?.text].filter(Boolean).join(", ")}
      open={props.open}
      onToggle={props.onToggle}
      quiet={line.dnp}
      summary={
        <>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text textRole="body" numberOfLines={1}>
              <Text className="font-t3-medium">{refs}</Text>
              <Text className="text-foreground-muted">{`  ${line.value}`}</Text>
            </Text>
            <Text textRole="footnote" numberOfLines={1} className="text-foreground-muted">
              {[`${line.qty}×`, packageOf(line.footprint), line.mpn || fabNumberOf(line)]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          {stock ? (
            <View className="shrink-0 items-end gap-0.5">
              <Text textRole="footnote" className={TONE_TEXT[stock.tone]}>
                {stock.text}
              </Text>
              {stock.under ? (
                <Text textRole="footnote" className="tabular-nums text-foreground-muted">
                  {stock.under}
                </Text>
              ) : null}
            </View>
          ) : null}
        </>
      }
    >
      <LineEditor {...props} />
    </OpenRow>
  );
}

function useStockWords(
  line: BomLine,
): { readonly text: string; readonly tone: Tone; readonly under?: string } | null {
  const gt = useGT();
  if (line.dnp) return { text: gt`Not fitted`, tone: "quiet" };
  const { stock } = line;
  if (!stock?.status) {
    return line.mpn || line.fab ? null : { text: gt`no part chosen`, tone: "quiet" };
  }
  const count = shortCount(Math.max(0, stock.stock ?? 0));
  const words: Record<string, string> = {
    in: gt`${{ count }} in stock`,
    low: gt`only ${{ count }} left`,
    out: gt`out of stock`,
    checking: gt`checking…`,
    unknown: gt`stock unknown`,
  };
  return {
    text: words[stock.status] ?? "",
    tone: stockTone(stock),
    under: [stock.price === undefined ? "" : dollars(stock.price), stock.class]
      .filter(Boolean)
      .join(" · "),
  };
}

type Field = "mpn" | "fab" | "dnp";
interface Undo {
  readonly field: Field;
  readonly was: string;
}

/** Says what a person can do about an edit only Backplane's own KiCad can make. */
function useWriteField({ hub, project, line }: LineProps) {
  const gt = useGT();
  return async (field: Field, value: string) => {
    try {
      return await hub.call<BomEditReply>(
        "mgmt.bom.edit",
        { project, refs: line.refs, field, value },
        EDIT_TIMEOUT_MS,
      );
    } catch (error) {
      if (!needsBackplaneKicad(error)) throw error;
      throw new Error(
        gt`Changing parts here needs Backplane's KiCad. Install it in Settings › Hardware & Editors.`,
      );
    }
  };
}

function LineEditor(props: LineProps) {
  const gt = useGT();
  const { line, hub, project, boards, act } = props;
  const writeField = useWriteField(props);
  const { busy, text, failed, press } = usePress();
  const [mpn, setMpn] = useState(line.mpn);
  const [fab, setFab] = useState(line.fab);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [searching, setSearching] = useState(false);

  const was = { mpn: line.mpn, fab: line.fab, dnp: line.dnp ? "yes" : "no" };
  const write = (field: Field, value: string, undoing = false) =>
    press(async () => {
      const reply = await writeField(field, value);
      const changed = (reply.changed ?? 0) > 0;
      setUndo(changed && !undoing ? { field, was: reply.was ?? was[field] } : null);
      if (undoing) {
        if (field === "mpn") setMpn(value);
        if (field === "fab") setFab(value);
        return gt`Put back`;
      }
      if (!changed) return gt`It already says that`;
      return reply.via === "kicad"
        ? gt`Changed in KiCad. Save it there to keep it.`
        : gt`Saved to the schematic`;
    });
  const take = (part: FabPart) =>
    press(async () => {
      let via: string | undefined;
      if (part.model) {
        via = (await writeField("mpn", part.model)).via;
        setMpn(part.model);
      }
      if (part.fab) {
        via = (await writeField("fab", part.fab)).via;
        setFab(part.fab);
      }
      setUndo(null);
      setSearching(false);
      return via === "kicad"
        ? gt`Changed in KiCad. Save it there to keep it.`
        : gt`Saved to the schematic`;
    });

  return (
    <View className="gap-3">
      <View className="gap-1">
        <Fact name={gt`Parts`} value={line.refs.join(", ")} />
        <Fact name={gt`Footprint`} value={line.footprint} />
        <Fact name={gt`Manufacturer`} value={line.mfr} />
        <Fact name={gt`Status`} value={line.lifecycle?.words ?? ""} />
        <Fact name={gt`Stock`} value={line.stock?.why ?? ""} />
      </View>
      <FieldEditor
        label={gt`Manufacturer part number`}
        value={mpn}
        saved={line.mpn}
        disabled={busy}
        onChange={setMpn}
        onSave={() => write("mpn", mpn.trim())}
      />
      <FieldEditor
        label={gt`Fab part number`}
        value={fab}
        saved={line.fab}
        disabled={busy}
        onChange={setFab}
        onSave={() => write("fab", fab.trim())}
      />
      <View className="-mx-4">
        <ListToggleRow
          label={gt`Do not fit`}
          value={line.dnp}
          disabled={busy}
          onValueChange={(next) => write("dnp", next ? "yes" : "no")}
        />
      </View>
      {busy || text ? (
        <View className="flex-row items-center gap-2">
          <View className="min-w-0 shrink">
            <PressNote text={busy ? gt`Working…` : text} failed={failed} />
          </View>
          {undo && !busy ? (
            <Button
              tone="text"
              size="compact"
              label={gt`Undo`}
              onPress={() => write(undo.field, undo.was, true)}
            />
          ) : null}
        </View>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        <Button
          size="compact"
          label={searching ? gt`Close the search` : gt`Find a part`}
          onPress={() => setSearching(!searching)}
        />
        <Button
          size="compact"
          label={gt`Show on the board`}
          onPress={() => act.show("board", line.refs)}
        />
        <LineMenu line={line} act={act} />
      </View>
      {searching ? (
        <PartSearch
          hub={hub}
          line={line}
          project={project}
          boards={boards}
          busy={busy}
          onTake={take}
        />
      ) : null}
    </View>
  );
}

function LineMenu({ line, act }: { readonly line: BomLine; readonly act: DesignActions }) {
  const gt = useGT();
  const words = describeLine(line);
  const search = line.mpn || line.mfr;
  const { draft } = act;
  const items: ReadonlyArray<AppBarMenuItem> = [
    {
      id: "copy",
      title: gt`Copy details`,
      icon: "doc.on.doc",
      onPress: () => copyTextWithHaptic(words),
    },
    ...(draft
      ? [
          {
            id: "ask",
            title: gt`Ask the agent about it`,
            icon: "text.bubble",
            onPress: () => draft(words),
          },
        ]
      : []),
    ...(search
      ? [
          {
            id: "web",
            title: gt`Search the web`,
            icon: "safari",
            onPress: () =>
              void tryOpenExternalUrl(
                `https://www.google.com/search?q=${encodeURIComponent(search)}`,
              ),
          },
        ]
      : []),
  ];
  return (
    <Menu
      accessibilityLabel={gt`More for this line`}
      actions={menuActionsFromAppBarItems(items)}
      onPressAction={({ nativeEvent }) => findAppBarMenuItem(items, nativeEvent.event)?.onPress()}
    >
      <View className="min-h-10 justify-center">
        <Chip icon="ellipsis" label={gt`More`} />
      </View>
    </Menu>
  );
}
