/** The project's parts: what each line is, whether the fab has it, and edits back to the schematic. */
import { useGT } from "gt-react";
import { CopyIcon, MoreHorizontalIcon, RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { cn } from "~/lib/utils";

import type { HubConnection } from "@t3tools/backplane/hub";
import { useLiveHub } from "../viewers/useHardwareViews";
import { VersionMenu } from "../viewers/VersionMenu";
import type { DesignVersion } from "@t3tools/backplane/hardware/viewer";
import { BomChanges } from "./BomChanges";
import {
  catalogQueryOf,
  describeLine,
  dollars,
  fabNumberOf,
  needsBackplaneKicad,
  findLines,
  needsWork,
  packageOf,
  refsText,
  searchPackageOf,
  shortCount,
  type BomEditReply,
  type BomLine,
  type BomStock,
  type BomValue,
  type FabPart,
  type Tone,
} from "@t3tools/backplane/hardware/model";
import {
  Figures,
  ListRow,
  PanelFrame,
  PanelMessage,
  PressNote,
  SearchBox,
  TONE_TEXT,
  type DesignActions,
  type DesignPanelProps,
} from "./parts";
import { usePress } from "./usePress";

const EDIT_TIMEOUT_MS = 120_000;
const SEARCH_LIMIT = 20;
/** A part with fewer left than this is as good as gone by the time a board is ordered. */
const MIN_STOCK = 10;

const stockTone = (stock: BomStock): Tone =>
  stock.status === "out"
    ? "bad"
    : stock.status === "low"
      ? "warn"
      : stock.status === "in"
        ? "ok"
        : "quiet";

export function BomPanel({ thread, project, value, act }: DesignPanelProps<BomValue>) {
  const gt = useGT();
  const hub = useLiveHub();
  const recheck = usePress();
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [since, setSince] = useState<DesignVersion | null>(null);
  const lines = value.lines ?? [];
  const shown = findLines(only === "work" ? lines.filter(needsWork) : lines, query);
  const live = value.source === "kicad";
  return (
    <PanelFrame
      title={gt`Bill of materials`}
      note={
        since
          ? gt`changes since ${{ version: since.label }}`
          : live
            ? gt`live from KiCad`
            : gt`from the saved schematic`
      }
      actions={
        <>
          {hub ? (
            <VersionMenu
              hub={hub}
              thread={thread}
              label={gt`See what changed since a version`}
              chosen={since}
              onChoose={setSince}
            />
          ) : null}
          {(value.lookups ?? 0) > 0 && !since ? (
            <Button
              variant="ghost-muted"
              size="sm"
              disabled={recheck.busy}
              onClick={() =>
                recheck.press(async () => {
                  await hub?.call("mgmt.bom.recheck", { project }, EDIT_TIMEOUT_MS);
                  return null;
                })
              }
            >
              {recheck.busy ? <Spinner /> : <RefreshCwIcon />}
              {gt`Check stock`}
            </Button>
          ) : null}
        </>
      }
    >
      {since && hub ? (
        <BomChanges
          key={`${since.kind}:${since.commit}`}
          hub={hub}
          thread={thread}
          project={project}
          since={since}
        />
      ) : (
        <>
          <BomFigures value={value} />
          <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 p-2">
            <div className="flex items-center gap-2">
              <ToggleGroup
                aria-label={gt`Lines to show`}
                value={[only || "all"]}
                onValueChange={([next]: string[]) => setOnly(next === "work" ? next : "")}
              >
                <ToggleGroupItem value="all">{gt`All lines`}</ToggleGroupItem>
                <ToggleGroupItem value="work">{gt`Needs a part`}</ToggleGroupItem>
              </ToggleGroup>
              {value.paused ? (
                <span className="text-muted-foreground text-xs">{gt`Stock check paused`}</span>
              ) : null}
            </div>
            <SearchBox
              label={gt`Find a reference, value or part number`}
              value={query}
              onChange={setQuery}
            />
            <PressNote text={recheck.failed ? recheck.text : null} failed />
          </div>
          {shown.length === 0 ? (
            <PanelMessage
              panel="bom"
              title={lines.length === 0 ? gt`The schematic has no parts yet` : gt`No line matches`}
            />
          ) : (
            <ul
              className="min-h-0 flex-1 overflow-y-auto p-2"
              data-workspace-focus-default
              tabIndex={-1}
            >
              {shown.map((line) => (
                <LineRow
                  key={line.id}
                  line={line}
                  open={line.id === picked}
                  onToggle={() => setPicked(line.id === picked ? null : line.id)}
                  project={project}
                  boards={value.boards ?? 1}
                  act={act}
                />
              ))}
              {(value.more ?? 0) > 0 ? (
                <li className="px-2 py-2 text-muted-foreground text-xs">
                  {gt`${{ count: value.more }} more lines are not shown`}
                </li>
              ) : null}
            </ul>
          )}
          {value.stock_note ? (
            <p className="shrink-0 border-t border-border/60 px-3 py-2 text-muted-foreground text-xs">
              {value.stock_note}
            </p>
          ) : null}
        </>
      )}
    </PanelFrame>
  );
}

function BomFigures({ value }: { readonly value: BomValue }) {
  const gt = useGT();
  const ready = value.readiness;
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
        ...((ready?.extended_fee_est ?? 0) > 0
          ? [{ label: gt`Extended part fees`, value: dollars(ready!.extended_fee_est!) }]
          : []),
      ]}
    />
  );
}

interface LineProps {
  readonly line: BomLine;
  readonly project: string;
  readonly boards: number;
  readonly act: DesignActions;
}

function LineRow(props: LineProps & { readonly open: boolean; readonly onToggle: () => void }) {
  const { line } = props;
  return (
    <ListRow
      open={props.open}
      onToggle={props.onToggle}
      quiet={line.dnp}
      summary={
        <>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 truncate font-medium">{refsText(line.refs)}</span>
              <span className="min-w-0 truncate text-muted-foreground">{line.value}</span>
            </span>
            <span className="block truncate text-muted-foreground text-xs">
              {[`${line.qty}×`, packageOf(line.footprint), line.mpn || fabNumberOf(line)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <LineStock line={line} />
        </>
      }
    >
      {props.open ? <LineEditor {...props} key={line.id} /> : null}
    </ListRow>
  );
}

function LineStock({ line }: { readonly line: BomLine }) {
  const gt = useGT();
  if (line.dnp) return <Badge variant="outline">{gt`Not fitted`}</Badge>;
  const stock = line.stock;
  if (!stock?.status) {
    return line.mpn || line.fab ? null : (
      <span className="shrink-0 text-muted-foreground text-xs">{gt`no part chosen`}</span>
    );
  }
  const count = shortCount(Math.max(0, stock.stock ?? 0));
  const words: Record<string, string> = {
    in: gt`${{ count }} in stock`,
    low: gt`only ${{ count }} left`,
    out: gt`out of stock`,
    checking: gt`checking…`,
    unknown: gt`stock unknown`,
  };
  return (
    <span className="shrink-0 text-right text-xs" title={stock.why || undefined}>
      <span className={cn("block", TONE_TEXT[stockTone(stock)])}>{words[stock.status]}</span>
      <span className="block text-muted-foreground tabular-nums">
        {[stock.price === undefined ? "" : dollars(stock.price), stock.class]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </span>
  );
}

type Field = "mpn" | "fab" | "dnp";
interface Undo {
  readonly field: Field;
  readonly was: string;
}

/** Says what a person can do about an edit only Backplane's own KiCad can make. */
function useWriteField() {
  const gt = useGT();
  return async (
    hub: HubConnection | undefined,
    project: string,
    line: BomLine,
    field: Field,
    value: string,
  ) => {
    if (hub === undefined) throw new Error(gt`Not connected to the hub.`);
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

function LineEditor({ line, project, boards, act }: LineProps) {
  const gt = useGT();
  const hub = useLiveHub();
  const writeField = useWriteField();
  const { busy, text, failed, press } = usePress();
  const [mpn, setMpn] = useState(line.mpn);
  const [fab, setFab] = useState(line.fab);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [searching, setSearching] = useState(false);

  const was = { mpn: line.mpn, fab: line.fab, dnp: line.dnp ? "yes" : "no" };
  const write = (field: Field, value: string, undoing = false) =>
    press(async () => {
      const reply = await writeField(hub, project, line, field, value);
      const changed = (reply.changed ?? 0) > 0;
      setUndo(changed && !undoing ? { field, was: reply.was ?? was[field] } : null);
      if (undoing) return gt`Put back`;
      if (!changed) return gt`It already says that`;
      return reply.via === "kicad"
        ? gt`Changed in KiCad. Save it there to keep it.`
        : gt`Saved to the schematic`;
    });
  const take = (part: FabPart) =>
    press(async () => {
      if (part.model) {
        await writeField(hub, project, line, "mpn", part.model);
        setMpn(part.model);
      }
      if (part.fab) {
        await writeField(hub, project, line, "fab", part.fab);
        setFab(part.fab);
      }
      setUndo(null);
      setSearching(false);
      return gt`Saved to the schematic`;
    });

  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        <Fact name={gt`Parts`}>{line.refs.join(", ")}</Fact>
        <Fact name={gt`Footprint`}>{line.footprint}</Fact>
        <Fact name={gt`Manufacturer`}>{line.mfr}</Fact>
        <Fact name={gt`Status`}>{line.lifecycle?.words ?? ""}</Fact>
      </dl>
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
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="outline"
          size="xs"
          aria-expanded={searching}
          onClick={() => setSearching(!searching)}
        >
          {gt`Find a part`}
        </Button>
        <Button variant="outline" size="xs" onClick={() => act.show("board", line.refs)}>
          {gt`Show on the board`}
        </Button>
        <LineMenu line={line} act={act} />
        <label className="ms-auto flex items-center gap-1.5 text-xs">
          <Checkbox
            checked={line.dnp}
            disabled={busy}
            onCheckedChange={(next) => write("dnp", next === true ? "yes" : "no")}
          />
          {gt`Do not fit`}
        </label>
      </div>
      <div className="flex items-center gap-2 empty:hidden">
        <PressNote text={text} failed={failed} />
        {undo ? (
          <Button
            variant="ghost-muted"
            size="xs"
            disabled={busy}
            onClick={() => write(undo.field, undo.was, true)}
          >
            {gt`Undo`}
          </Button>
        ) : null}
      </div>
      {searching ? (
        <PartSearch line={line} project={project} boards={boards} busy={busy} onTake={take} />
      ) : null}
    </div>
  );
}

function Fact({ name, children }: { readonly name: string; readonly children: string }) {
  if (!children) return null;
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function FieldEditor(props: {
  readonly label: string;
  readonly value: string;
  readonly saved: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
  readonly onSave: () => void;
}) {
  const gt = useGT();
  const changed = props.value.trim() !== props.saved;
  return (
    <form
      className="flex items-end gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed) props.onSave();
      }}
    >
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
        <span className="text-muted-foreground">{props.label}</span>
        <Input
          size="sm"
          value={props.value}
          disabled={props.disabled}
          spellCheck={false}
          onChange={(event) => props.onChange(event.currentTarget.value)}
        />
      </label>
      <Button type="submit" variant="outline" size="sm" disabled={!changed || props.disabled}>
        {gt`Save`}
      </Button>
    </form>
  );
}

function LineMenu({ line, act }: { readonly line: BomLine; readonly act: DesignActions }) {
  const gt = useGT();
  const words = describeLine(line);
  const search = line.mpn || line.mfr;
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost-muted" size="icon-xs" aria-label={gt`More for this line`} />}
      >
        <MoreHorizontalIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuItem onClick={() => void navigator.clipboard.writeText(words)}>
          <CopyIcon />
          {gt`Copy details`}
        </MenuItem>
        <MenuItem onClick={() => act.draft(words)}>{gt`Ask the agent about it`}</MenuItem>
        {search ? (
          <MenuItem
            onClick={() =>
              window.open(
                `https://www.google.com/search?${new URLSearchParams({ q: search })}`,
                "_blank",
                "noopener,noreferrer",
              )
            }
          >
            {gt`Search the web`}
          </MenuItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/** The fab's catalogue, and the parts it says can stand in for the line's. */
function PartSearch(props: {
  readonly line: BomLine;
  readonly project: string;
  readonly boards: number;
  readonly busy: boolean;
  readonly onTake: (part: FabPart) => void;
}) {
  const gt = useGT();
  const hub = useLiveHub();
  const { line, project } = props;
  const { busy, text, failed, press } = usePress();
  const [query, setQuery] = useState(catalogQueryOf(line));
  const [samePackage, setSamePackage] = useState(searchPackageOf(line.footprint) !== "");
  const [noFee, setNoFee] = useState(false);
  const [parts, setParts] = useState<ReadonlyArray<FabPart> | null>(null);
  const need = line.stock?.need ?? line.qty * props.boards;
  const number = fabNumberOf(line);
  const read = (call: () => Promise<ReadonlyArray<FabPart> | undefined>) =>
    press(async () => {
      setParts(null);
      setParts((await call()) ?? []);
      return null;
    });
  const search = () =>
    read(async () => {
      const reply = await hub?.call<{ readonly results?: ReadonlyArray<FabPart> }>(
        "mgmt.bom.search",
        {
          project,
          query: query.trim(),
          package: samePackage ? searchPackageOf(line.footprint) : "",
          library_type: noFee ? "no_fee" : "all",
          min_stock: MIN_STOCK,
          need,
          limit: SEARCH_LIMIT,
        },
        EDIT_TIMEOUT_MS,
      );
      return reply?.results;
    });
  const alternatives = () =>
    read(async () => {
      const reply = await hub?.call<{ readonly alternatives?: ReadonlyArray<FabPart> }>(
        "mgmt.bom.alts",
        { project, fab: number, need },
        EDIT_TIMEOUT_MS,
      );
      return reply?.alternatives;
    });
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-background p-2">
      <div className="flex items-center gap-1.5">
        <SearchBox
          label={gt`Search the fab's parts`}
          value={query}
          onChange={setQuery}
          onEnter={search}
        />
        <Button variant="outline" size="sm" disabled={busy || !query.trim()} onClick={search}>
          {gt`Search`}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {searchPackageOf(line.footprint) ? (
          <label className="flex items-center gap-1.5">
            <Checkbox
              checked={samePackage}
              onCheckedChange={(next) => setSamePackage(next === true)}
            />
            {gt`Only ${{ name: searchPackageOf(line.footprint) }}`}
          </label>
        ) : null}
        <label className="flex items-center gap-1.5">
          <Checkbox checked={noFee} onCheckedChange={(next) => setNoFee(next === true)} />
          {gt`Without a loading fee`}
        </label>
        {number.startsWith("C") ? (
          <Button variant="ghost-muted" size="xs" disabled={busy} onClick={alternatives}>
            {gt`Show alternatives to ${{ number }}`}
          </Button>
        ) : null}
      </div>
      <PressNote text={busy ? gt`Searching…` : text} failed={failed} />
      {parts?.length === 0 ? (
        <p className="text-muted-foreground text-xs">{gt`No part in stock matches.`}</p>
      ) : null}
      {parts && parts.length > 0 ? (
        <ul className="max-h-72 overflow-y-auto">
          {parts.map((part, index) => (
            <li
              key={`${part.fab ?? ""}:${part.model ?? index}`}
              className="flex items-center gap-2 rounded-md px-1 py-1 text-xs hover:bg-accent/50"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{part.model || part.fab}</span>
                <span className="block truncate text-muted-foreground">
                  {[part.mfr, part.package, part.fab, part.class].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-right text-muted-foreground tabular-nums">
                <span className="block">{shortCount(Math.max(0, part.stock ?? 0))}</span>
                <span className="block">
                  {typeof part.price === "number" ? dollars(part.price) : ""}
                </span>
              </span>
              <Button
                variant="outline"
                size="xs"
                disabled={props.busy}
                onClick={() => props.onTake(part)}
              >
                {gt`Use`}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
