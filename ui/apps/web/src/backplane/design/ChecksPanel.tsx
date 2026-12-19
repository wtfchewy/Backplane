/** Everything that checks the design, in one list: DRC, ERC, and what the hub's reviews add. */
import { useGT } from "gt-react";
import { ChevronDownIcon, PlayIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "~/components/ui/menu";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { cn } from "~/lib/utils";
import { useDebouncedValue } from "~/state/queries";

import { reason } from "@t3tools/backplane/rpc";
import { useLiveHub } from "../viewers/useHardwareViews";
import { Checklist } from "./Checklist";
import {
  groupFindings,
  placeOf,
  severityTone,
  type CheckRun,
  type ChecksValue,
  type Finding,
  type FindingGroup,
} from "@t3tools/backplane/hardware/model";
import {
  ListRow,
  PanelFrame,
  PanelMessage,
  PanelWaiting,
  PressNote,
  SearchBox,
  TONE_DOT,
  TONE_TEXT,
  type DesignActions,
  type DesignPanelProps,
} from "./parts";
import { usePress } from "./usePress";

const MOST_FINDINGS = 1000;
const FIRST_ROWS = 6;

interface Filter {
  readonly severity: string;
  readonly source: string;
  readonly q: string;
}

interface Found {
  readonly total: number;
  readonly findings: ReadonlyArray<Finding>;
}

const runs = (value: ChecksValue) => [value.drc, value.erc, ...Object.values(value.sources ?? {})];
/** Changes whenever a check has a new result. */
const revisionOf = (value: ChecksValue) =>
  runs(value)
    .map((run) => `${run?.at ?? ""}:${run?.counts?.excluded ?? ""}`)
    .join("|");

function useFindings(project: string, revision: string, filter: Filter) {
  const hub = useLiveHub();
  const [found, setFound] = useState<Found | { readonly error: string } | null>(null);
  const { severity, source, q } = filter;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for the findings when the filter or a check's result changes
  useEffect(() => {
    if (!hub) return;
    let current = true;
    void hub
      .call<Found>("kicad.checks.list", { project, severity, source, q, limit: MOST_FINDINGS })
      .then(
        (reply) => current && setFound(reply),
        (error: unknown) => current && setFound({ error: reason(error) }),
      );
    return () => {
      current = false;
    };
  }, [hub, project, revision, severity, source, q]);
  return found;
}

export function ChecksPanel({ thread, project, value, act }: DesignPanelProps<ChecksValue>) {
  const gt = useGT();
  const hub = useLiveHub();
  const { busy, text, failed, press } = usePress();
  const [severity, setSeverity] = useState("");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const q = useDebouncedValue(query.trim(), 200);
  const found = useFindings(project, revisionOf(value), { severity, source, q });
  const running = runs(value).some((run) => run?.state === "running" || run?.state === "deferred");
  const names: Record<string, string> = { drc: "DRC", erc: "ERC" };
  for (const id of value.order ?? []) names[id] = value.sources?.[id]?.label || id;
  const start = (full: boolean) =>
    press(async () => {
      await hub?.call("kicad.checks.run", { project, ...(full ? { full } : {}) });
      return null;
    });
  const library = runs(value).some((run) => run?.note);
  return (
    <PanelFrame
      title={gt`Design checks`}
      actions={
        <>
          <Button
            variant="ghost-muted"
            size="sm"
            disabled={busy || running}
            onClick={() => start(false)}
          >
            {busy || running ? <Spinner /> : <PlayIcon />}
            {running ? gt`Checking…` : gt`Run`}
          </Button>
          {library ? (
            <Button
              variant="ghost-muted"
              size="sm"
              title={gt`Also checks every footprint and symbol against its library. It takes longer.`}
              disabled={busy || running}
              onClick={() => start(true)}
            >
              <RefreshCwIcon />
              {gt`Run with libraries`}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 p-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs">
          {value.drc ? <RunState name="DRC" run={value.drc} /> : null}
          {value.erc ? <RunState name="ERC" run={value.erc} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            aria-label={gt`Severity`}
            value={[severity || "all"]}
            onValueChange={([next]: string[]) => setSeverity(next === "all" ? "" : (next ?? ""))}
          >
            <ToggleGroupItem value="all">{gt`All`}</ToggleGroupItem>
            <ToggleGroupItem value="error">{gt`Errors`}</ToggleGroupItem>
            <ToggleGroupItem value="warning">{gt`Warnings`}</ToggleGroupItem>
            <ToggleGroupItem value="excluded">{gt`Excluded`}</ToggleGroupItem>
          </ToggleGroup>
          <SourceMenu names={names} value={source} onChange={setSource} />
        </div>
        <SearchBox label={gt`Find a rule, part or net`} value={query} onChange={setQuery} />
        <PressNote text={busy ? null : text} failed={failed} />
      </div>
      <Checklist thread={thread} />
      <FindingList found={found} names={names} running={running} project={project} act={act} />
    </PanelFrame>
  );
}

function RunState({ name, run }: { readonly name: string; readonly run: CheckRun }) {
  const gt = useGT();
  const errors = run.counts?.error ?? 0;
  const warnings = run.counts?.warning ?? 0;
  const tone = run.state === "failed" || errors > 0 ? "bad" : warnings > 0 ? "warn" : "ok";
  const words: Record<string, string> = {
    none: gt`not run yet`,
    running: gt`checking…`,
    deferred: gt`waiting`,
    failed: gt`could not run`,
  };
  const counts =
    errors + warnings === 0
      ? gt`no problems`
      : [
          ...(errors > 0 ? [gt`${{ count: errors }} errors`] : []),
          ...(warnings > 0 ? [gt`${{ count: warnings }} warnings`] : []),
        ].join(", ");
  const plain = run.state in words && run.state !== "failed";
  return (
    <span className="min-w-0" title={run.reason || undefined}>
      <span className="font-medium">{name}</span>{" "}
      <span className={plain ? TONE_TEXT.quiet : TONE_TEXT[tone]}>
        {words[run.state] ?? counts}
      </span>
      {run.state === "stale" ? (
        <span className="text-muted-foreground"> {gt`(before the last change)`}</span>
      ) : null}
      {run.unsaved ? <span className="text-muted-foreground"> {gt`(live, unsaved)`}</span> : null}
      {run.state === "failed" && run.reason ? (
        <span className="text-muted-foreground">: {run.reason}</span>
      ) : null}
    </span>
  );
}

function SourceMenu(props: {
  readonly names: Readonly<Record<string, string>>;
  readonly value: string;
  readonly onChange: (source: string) => void;
}) {
  const gt = useGT();
  const all = gt`Every check`;
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost-muted" size="compact" className="min-w-0" />}>
        <span className="truncate">{props.names[props.value] ?? all}</span>
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup value={props.value} onValueChange={(next: string) => props.onChange(next)}>
          <MenuRadioItem value="">{all}</MenuRadioItem>
          {Object.entries(props.names).map(([id, name]) => (
            <MenuRadioItem key={id} value={id}>
              {name}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

function FindingList(props: {
  readonly found: ReturnType<typeof useFindings>;
  readonly names: Readonly<Record<string, string>>;
  readonly running: boolean;
  readonly project: string;
  readonly act: DesignActions;
}) {
  const gt = useGT();
  const [picked, setPicked] = useState<string | null>(null);
  const { found } = props;
  if (found === null) return <PanelWaiting text={gt`Reading the checks…`} />;
  if ("error" in found) {
    return (
      <PanelMessage
        panel="checks"
        title={gt`Could not read the checks`}
        text={found.error}
        failed
      />
    );
  }
  if (found.findings.length === 0) {
    return props.running ? (
      <PanelWaiting text={gt`Checking the design…`} />
    ) : (
      <PanelMessage panel="checks" title={gt`Nothing to fix here`} />
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2" data-workspace-focus-default tabIndex={-1}>
      {groupFindings(found.findings).map((group) => (
        <Group
          key={group.key}
          group={group}
          name={props.names[group.source] ?? group.source}
          picked={picked}
          onPick={(id) => setPicked(id === picked ? null : id)}
          project={props.project}
          act={props.act}
        />
      ))}
      {found.total > found.findings.length ? (
        <p className="px-2 py-2 text-muted-foreground text-xs">
          {gt`Showing the first ${{ shown: found.findings.length }} of ${{ total: found.total }}. Search to find the rest.`}
        </p>
      ) : null}
    </div>
  );
}

function Group(props: {
  readonly group: FindingGroup;
  readonly name: string;
  readonly picked: string | null;
  readonly onPick: (id: string) => void;
  readonly project: string;
  readonly act: DesignActions;
}) {
  const gt = useGT();
  const [whole, setWhole] = useState(false);
  const { group } = props;
  const tone = severityTone(group.severity);
  const rows = whole ? group.findings : group.findings.slice(0, FIRST_ROWS);
  const rest = group.findings.length - rows.length;
  return (
    <section className="mb-3">
      <h3 className="flex items-center gap-2 px-2 py-1 text-muted-foreground text-xs">
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[tone])} />
        <span className="min-w-0 truncate font-medium text-foreground/80">
          {group.rule.replaceAll("_", " ")}
        </span>
        <span className="shrink-0">{props.name}</span>
        <span className="ms-auto shrink-0 tabular-nums">{group.findings.length}</span>
      </h3>
      <ul>
        {rows.map((finding) => (
          <FindingRow
            key={finding.id}
            finding={finding}
            open={finding.id === props.picked}
            onToggle={() => props.onPick(finding.id)}
            project={props.project}
            act={props.act}
          />
        ))}
      </ul>
      {rest > 0 ? (
        <Button variant="ghost-muted" size="xs" className="ms-1" onClick={() => setWhole(true)}>
          {gt`Show ${{ count: rest }} more`}
        </Button>
      ) : null}
    </section>
  );
}

function FindingRow(props: {
  readonly finding: Finding;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly project: string;
  readonly act: DesignActions;
}) {
  const gt = useGT();
  const hub = useLiveHub();
  const { busy, text, failed, press } = usePress();
  const { finding } = props;
  const place = placeOf(finding);
  const things = (finding.anchors ?? []).map((anchor) => anchor.text).filter(Boolean);
  const fix = () =>
    press(async () => {
      const reply = await hub?.call<{ readonly text?: string }>("kicad.checks.fix", {
        project: props.project,
        id: finding.id,
      });
      if (reply?.text) props.act.tellAgent(reply.text);
      return null;
    });
  return (
    <ListRow
      open={props.open}
      onToggle={props.onToggle}
      summary={
        <span className="min-w-0 flex-1">
          <span className={cn("block", !props.open && "truncate")}>{finding.title}</span>
          {props.open ? null : (
            <span className="block truncate text-muted-foreground text-xs">
              {things.join(" · ") || finding.detail}
            </span>
          )}
        </span>
      }
    >
      {things.length > 0 ? (
        <ul className="mb-1.5 text-muted-foreground text-xs">
          {things.map((thing, index) => (
            <li key={`${index}:${thing}`} className="break-words">
              {thing}
            </li>
          ))}
        </ul>
      ) : finding.detail ? (
        <p className="mb-1.5 text-muted-foreground text-xs">{finding.detail}</p>
      ) : null}
      {finding.fix ? <p className="mb-2 text-xs">{finding.fix}</p> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        {place ? (
          <Button
            variant="outline"
            size="xs"
            onClick={() => props.act.show(place.view, place.refs, place.box)}
          >
            {place.view === "board" ? gt`Show on the board` : gt`Show in the schematic`}
          </Button>
        ) : null}
        <Button variant="outline" size="xs" disabled={busy} onClick={fix}>
          {gt`Fix with agent`}
        </Button>
        <PressNote text={busy ? null : text} failed={failed} />
      </div>
    </ListRow>
  );
}
