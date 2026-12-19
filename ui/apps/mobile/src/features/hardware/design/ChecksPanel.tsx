/** Everything that checks the design, in one list: DRC, ERC, and what the hub's reviews add. */
import {
  groupFindings,
  placeOf,
  severityTone,
  type CheckRun,
  type ChecksValue,
  type Finding,
  type FindingGroup,
} from "@t3tools/backplane/hardware/model";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import type { AppBarMenuItem } from "../../../components/ui/AppBar.types";
import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { SegmentedControl } from "../../../components/ui/SegmentedControl";
import { useDebouncedValue } from "../../../state/queries";
import { Checklist } from "./Checklist";
import {
  CardRow,
  OpenRow,
  PanelList,
  PanelWaiting,
  PressNote,
  ToneDot,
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

type Row =
  | { readonly kind: "group"; readonly key: string; readonly group: FindingGroup }
  | {
      readonly kind: "finding";
      readonly key: string;
      readonly finding: Finding;
      readonly first: boolean;
      readonly last: boolean;
    }
  | { readonly kind: "more"; readonly key: string; readonly group: string; readonly count: number };

const runs = (value: ChecksValue) => [value.drc, value.erc, ...Object.values(value.sources ?? {})];
/** Changes whenever a check has a new result. */
const revisionOf = (value: ChecksValue) =>
  runs(value)
    .map((run) => `${run?.at ?? ""}:${run?.counts?.excluded ?? ""}`)
    .join("|");

function rowsOf(findings: ReadonlyArray<Finding>, whole: ReadonlySet<string>): ReadonlyArray<Row> {
  return groupFindings(findings).flatMap((group): ReadonlyArray<Row> => {
    const shown = whole.has(group.key) ? group.findings : group.findings.slice(0, FIRST_ROWS);
    const rest = group.findings.length - shown.length;
    return [
      { kind: "group", key: `group:${group.key}`, group },
      ...shown.map((finding, index) => ({
        kind: "finding" as const,
        key: finding.id,
        finding,
        first: index === 0,
        last: rest === 0 && index === shown.length - 1,
      })),
      ...(rest > 0
        ? [{ kind: "more" as const, key: `more:${group.key}`, group: group.key, count: rest }]
        : []),
    ];
  });
}

function useFindings(hub: HubConnection, project: string, revision: string, filter: Filter) {
  const [found, setFound] = useState<Found | { readonly error: string } | null>(null);
  const { severity, source, q } = filter;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for the findings when the filter or a check's result changes
  useEffect(() => {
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

export function ChecksPanel(props: DesignPanelProps<ChecksValue>) {
  const gt = useGT();
  const { page, hub, thread, project, value, act } = props;
  const { busy, text, failed, press } = usePress();
  const [severity, setSeverity] = useState("");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  const q = useDebouncedValue(query.trim(), 200);
  const found = useFindings(hub, project, revisionOf(value), { severity, source, q });
  const running = runs(value).some((run) => run?.state === "running" || run?.state === "deferred");
  const names: Record<string, string> = { drc: "DRC", erc: "ERC" };
  for (const id of value.order ?? []) names[id] = value.sources?.[id]?.label || id;
  const start = (full: boolean) =>
    press(async () => {
      await hub.call("kicad.checks.run", { project, ...(full ? { full } : {}) });
      return null;
    });
  const findings = found !== null && "findings" in found ? found.findings : [];
  const sourceItem = (id: string, title: string): AppBarMenuItem => ({
    id: `source:${id}`,
    title,
    selected: source === id,
    onPress: () => setSource(id),
  });
  return (
    <PanelList
      page={page}
      bar={{
        actions: [
          {
            accessibilityLabel: running ? gt`Checking…` : gt`Run the checks`,
            icon: "play",
            loading: busy || running,
            onPress: () => start(false),
          },
        ],
        menus: [
          {
            title: gt`Filter checks`,
            icon: source
              ? "line.3.horizontal.decrease.circle.fill"
              : "line.3.horizontal.decrease.circle",
            items: [
              {
                id: "sources",
                inline: true,
                items: [
                  sourceItem("", gt`Every check`),
                  ...Object.entries(names).map(([id, name]) => sourceItem(id, name)),
                ],
              },
              ...(runs(value).some((run) => run?.note)
                ? [
                    {
                      id: "full",
                      title: gt`Run with libraries`,
                      subtitle: gt`Also checks every footprint and symbol. Takes longer.`,
                      disabled: busy || running,
                      onPress: () => start(true),
                    },
                  ]
                : []),
            ],
          },
        ],
        search: {
          value: query,
          onChangeText: setQuery,
          placeholder: gt`Find a rule, part or net`,
        },
      }}
      rows={rowsOf(findings, whole)}
      keyOf={(row) => row.key}
      kindOf={(row) => row.kind}
      extra={picked}
      header={
        <>
          <View className="gap-1 px-2">
            {value.drc ? <RunState name="DRC" run={value.drc} /> : null}
            {value.erc ? <RunState name="ERC" run={value.erc} /> : null}
          </View>
          <SegmentedControl
            role="button"
            options={[
              { value: "", label: gt`All` },
              { value: "error", label: gt`Errors` },
              { value: "warning", label: gt`Warnings` },
              { value: "excluded", label: gt`Excluded` },
            ]}
            selected={severity}
            onSelect={setSeverity}
          />
          <PressNote text={text} failed={failed} />
          <Checklist hub={hub} thread={thread} />
        </>
      }
      footer={<Below found={found} running={running} />}
      renderRow={(row) => {
        if (row.kind === "group") {
          return <GroupHead group={row.group} name={names[row.group.source] ?? row.group.source} />;
        }
        if (row.kind === "more") {
          return (
            <CardRow first={false} last>
              <Button
                tone="text"
                label={gt`Show ${{ count: row.count }} more`}
                onPress={() => setWhole(new Set([...whole, row.group]))}
              />
            </CardRow>
          );
        }
        const { finding } = row;
        return (
          <CardRow first={row.first} last={row.last}>
            <FindingRow
              finding={finding}
              open={finding.id === picked}
              onToggle={() => setPicked(finding.id === picked ? null : finding.id)}
              hub={hub}
              project={project}
              act={act}
            />
          </CardRow>
        );
      }}
    />
  );
}

function Below(props: {
  readonly found: ReturnType<typeof useFindings>;
  readonly running: boolean;
}) {
  const gt = useGT();
  const { found } = props;
  if (found === null) return <PanelWaiting text={gt`Reading the checks…`} />;
  if ("error" in found) {
    return (
      <EmptyState variant="plain" title={gt`Could not read the checks`} detail={found.error} />
    );
  }
  if (found.findings.length === 0) {
    return props.running ? (
      <PanelWaiting text={gt`Checking the design…`} />
    ) : (
      <EmptyState variant="plain" title={gt`Nothing to fix here`} detail="" />
    );
  }
  return found.total > found.findings.length ? (
    <Text textRole="footnote" className="px-2 py-4 text-foreground-muted">
      {gt`Showing the first ${{ shown: found.findings.length }} of ${{ total: found.total }}. Search to find the rest.`}
    </Text>
  ) : null;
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
  const after = [
    run.state === "stale" ? gt`(before the last change)` : "",
    run.unsaved ? gt`(live, unsaved)` : "",
    run.state === "failed" ? (run.reason ?? "") : "",
  ].filter(Boolean);
  return (
    <Text textRole="footnote">
      <Text className="font-t3-medium">{name}</Text>{" "}
      <Text className={plain ? TONE_TEXT.quiet : TONE_TEXT[tone]}>
        {words[run.state] ?? counts}
      </Text>
      {after.length > 0 ? (
        <Text className="text-foreground-muted">{` ${after.join(" ")}`}</Text>
      ) : null}
    </Text>
  );
}

function GroupHead({ group, name }: { readonly group: FindingGroup; readonly name: string }) {
  return (
    <View className="flex-row items-center gap-2 px-2 pb-2 pt-5">
      <ToneDot tone={severityTone(group.severity)} />
      <Text textRole="footnote" numberOfLines={1} className="shrink font-t3-medium">
        {group.rule.replaceAll("_", " ")}
      </Text>
      <Text textRole="footnote" className="text-foreground-muted">
        {name}
      </Text>
      <Text textRole="footnote" className="flex-1 text-right tabular-nums text-foreground-muted">
        {group.findings.length}
      </Text>
    </View>
  );
}

function FindingRow(props: {
  readonly finding: Finding;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly hub: HubConnection;
  readonly project: string;
  readonly act: DesignActions;
}) {
  const gt = useGT();
  const { busy, text, failed, press } = usePress();
  const { finding, open } = props;
  const { tellAgent } = props.act;
  const place = placeOf(finding);
  const things = (finding.anchors ?? []).map((anchor) => anchor.text).filter(Boolean);
  const under = things.length > 0 ? things : finding.detail ? [finding.detail] : [];
  const fix = (tell: (text: string) => void) =>
    press(async () => {
      const reply = await props.hub.call<{ readonly text?: string }>("kicad.checks.fix", {
        project: props.project,
        id: finding.id,
      });
      if (reply.text) tell(reply.text);
      return null;
    });
  return (
    <OpenRow
      label={[finding.title, ...under].join(", ")}
      open={open}
      onToggle={props.onToggle}
      summary={
        <View className="min-w-0 flex-1 gap-0.5">
          <Text textRole="body" {...(open ? {} : { numberOfLines: 2 })}>
            {finding.title}
          </Text>
          {open || under.length === 0 ? null : (
            <Text textRole="footnote" numberOfLines={1} className="text-foreground-muted">
              {under.join(" · ")}
            </Text>
          )}
        </View>
      }
    >
      {under.length > 0 ? (
        <Text textRole="footnote" selectable className="text-foreground-muted">
          {under.join("\n")}
        </Text>
      ) : null}
      {finding.fix ? <Text textRole="footnote">{finding.fix}</Text> : null}
      {place || tellAgent ? (
        <View className="flex-row flex-wrap gap-2">
          {place ? (
            <Button
              size="compact"
              label={place.view === "board" ? gt`Show on the board` : gt`Show in the schematic`}
              onPress={() => props.act.show(place.view, place.refs, place.box)}
            />
          ) : null}
          {tellAgent ? (
            <Button
              size="compact"
              label={gt`Fix with agent`}
              loading={busy}
              onPress={() => fix(tellAgent)}
            />
          ) : null}
        </View>
      ) : null}
      <PressNote text={text} failed={failed} />
    </OpenRow>
  );
}
