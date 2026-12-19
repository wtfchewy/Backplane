/** What the project's fab can make, how the board compares, and the design review. */
import { useGT } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";

import { useLiveHub } from "../viewers/useHardwareViews";
import { LatestRelease } from "./LatestRelease";
import {
  dayOf,
  webSource,
  type FabLimitSide,
  type FabValue,
  type Tone,
} from "@t3tools/backplane/hardware/model";
import { PanelFrame, PanelMessage, PressNote, TONE_DOT, type DesignPanelProps } from "./parts";
import { usePress } from "./usePress";

/** Reading the fab's pages, or reviewing a whole design, takes minutes. */
const FAB_TIMEOUT_MS = 10 * 60_000;
const MOST_CHANGES = 12;

export function FabPanel({ thread, project, value, act }: DesignPanelProps<FabValue>) {
  const gt = useGT();
  const hub = useLiveHub();
  const { busy, text, failed, press } = usePress();
  const send = (action: string, more: Record<string, unknown> = {}) =>
    press(async () => {
      await hub?.call("fab.profile", { project, pro: project, action, ...more }, FAB_TIMEOUT_MS);
      return null;
    });
  if (value.error) {
    return (
      <PanelFrame title={gt`Fab limits`}>
        <PanelMessage
          panel="fab"
          title={gt`Could not read the fab's limits`}
          text={value.error}
          failed
        />
      </PanelFrame>
    );
  }
  const button = (label: string, onClick: () => void) => (
    <Button variant="outline" size="xs" disabled={busy} onClick={onClick}>
      {label}
    </Button>
  );
  const rules = rulesOf(value.drc?.state);
  const stackup = value.stackup;
  const proposed = stackup?.by === "proposed";
  return (
    <PanelFrame
      title={gt`Fab limits`}
      note={[value.fab?.toUpperCase(), value.board].filter(Boolean).join(" · ")}
      actions={
        <Button
          variant="ghost-muted"
          size="sm"
          disabled={busy}
          title={gt`Reads the fab's own pages again`}
          onClick={() => send("refresh")}
        >
          {busy ? <Spinner /> : <RefreshCwIcon />}
          {gt`Refresh`}
        </Button>
      }
    >
      <div
        className="min-h-0 flex-1 overflow-y-auto p-2"
        data-workspace-focus-default
        tabIndex={-1}
      >
        <ul className="mb-3">
          <ReviewRow value={value} button={button} onReview={() => send("review")} act={act} />
          {rules === "noproject" ? null : (
            <Row
              tone={rules === "current" ? "ok" : "warn"}
              text={
                rules === "current"
                  ? gt`The board's design rules have this fab's limits`
                  : rules === "stale"
                    ? gt`The board's design rules have older limits of this fab`
                    : gt`The board's design rules do not have this fab's limits`
              }
            >
              {rules === "current"
                ? null
                : button(rules === "stale" ? gt`Update the rules` : gt`Add to the rules`, () =>
                    send("drc"),
                  )}
            </Row>
          )}
          {(value.conflicts ?? []).map((conflict) => (
            <Row key={conflict} tone="bad" text={conflict} />
          ))}
          {(value.suggestions ?? []).map((item) => (
            <Row
              key={item.key}
              tone="warn"
              text={gt`${{ name: item.label || item.key }}: the board has ${{ board: item.project ?? "?" }} mm, the fab makes ${{ fab: item.fab ?? "?" }} mm`}
            >
              {button(gt`Use the fab's`, () => send("apply", { key: item.key }))}
            </Row>
          ))}
          {stackup?.chosen ? (
            <Row
              tone={proposed ? "warn" : "ok"}
              text={
                proposed
                  ? gt`Suggested stackup: ${{ name: stackup.chosen }}`
                  : gt`Stackup: ${{ name: stackup.chosen }}`
              }
              note={[
                stackup.why,
                stackup.outer_50_mm
                  ? gt`50 Ω is ${{ width: stackup.outer_50_mm }} mm wide on the outer layers`
                  : "",
              ]
                .filter(Boolean)
                .join(". ")}
            >
              {proposed ? button(gt`Use it`, () => send("stackup", { id: stackup.chosen })) : null}
            </Row>
          ) : null}
          {(value.changed?.length ?? 0) > 0 ? (
            <Row
              tone="warn"
              text={gt`The fab changed its limits since you last looked`}
              note={value.changed!.slice(0, MOST_CHANGES).join("\n")}
            >
              {button(gt`Mark as seen`, () => send("seen"))}
            </Row>
          ) : null}
        </ul>
        <PressNote text={busy ? null : text} failed={failed} />
        {hub ? <LatestRelease hub={hub} thread={thread} openFile={act.openFile} /> : null}
        <LimitTable value={value} />
      </div>
    </PanelFrame>
  );
}

const rulesOf = (state: string | undefined) =>
  state === "current" || state === "stale" || state === "none" ? state : "noproject";

function Row(props: {
  readonly tone: Tone;
  readonly text: string;
  readonly note?: string;
  readonly children?: ReactNode;
}) {
  return (
    <li className="flex items-start gap-2.5 px-2 py-1.5 text-sm">
      <span
        aria-hidden
        className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", TONE_DOT[props.tone])}
      />
      <span className="min-w-0 flex-1">
        {props.text}
        {props.note ? (
          <span className="block whitespace-pre-line text-muted-foreground text-xs">
            {props.note}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">{props.children}</span>
    </li>
  );
}

function ReviewRow({
  value,
  button,
  onReview,
  act,
}: Pick<DesignPanelProps<FabValue>, "value" | "act"> & {
  readonly button: (label: string, onClick: () => void) => ReactNode;
  readonly onReview: () => void;
}) {
  const gt = useGT();
  const review = value.review;
  if (review?.running) return <Row tone="quiet" text={gt`Reviewing the design…`} />;
  const at = review?.at;
  const counts = review?.counts;
  const judge = review?.judge;
  return (
    <Row
      tone={
        !at
          ? "quiet"
          : (counts?.error ?? 0) > 0
            ? "bad"
            : (counts?.warning ?? 0) > 0
              ? "warn"
              : "ok"
      }
      text={
        at
          ? gt`Design review: ${{ errors: counts?.error ?? 0 }} to fix, ${{ warnings: counts?.warning ?? 0 }} to look at`
          : gt`This design has not been reviewed yet`
      }
      {...(at ? { note: gt`${{ day: dayOf(at > 1e11 ? at / 1000 : at) }}` } : {})}
    >
      {at ? button(gt`See findings`, () => act.openPanel("checks")) : null}
      {judge ? button(gt`Check datasheets`, () => act.tellAgent(judge)) : null}
      {button(at ? gt`Review again` : gt`Review`, onReview)}
    </Row>
  );
}

function LimitTable({ value }: { readonly value: FabValue }) {
  const gt = useGT();
  const limits = value.limits ?? [];
  if (limits.length === 0) return null;
  const extra = limits.some((limit) => limit.extra);
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-muted-foreground">
        <tr className="border-b border-border/60">
          <th className="px-2 py-1.5 font-normal">{gt`Limit`}</th>
          <th className="px-2 py-1.5 font-normal">{gt`Base price`}</th>
          {extra ? <th className="px-2 py-1.5 font-normal">{gt`Costs more`}</th> : null}
          <th className="px-2 py-1.5 text-right font-normal">{gt`Read on`}</th>
        </tr>
      </thead>
      <tbody>
        {limits.map((limit) => (
          <tr key={limit.key} className="border-b border-border/40 align-top">
            <td
              className={cn(
                "px-2 py-1.5",
                limit.changed && "text-warning-foreground",
                limit.inherited && "text-muted-foreground",
              )}
            >
              {limit.label}
            </td>
            <td className="px-2 py-1.5 tabular-nums" title={limit.free?.note || undefined}>
              {limit.free?.text || "—"}
            </td>
            {extra ? (
              <td
                className="px-2 py-1.5 text-muted-foreground tabular-nums"
                title={limit.extra?.note || undefined}
              >
                {limit.extra?.text || "—"}
              </td>
            ) : null}
            <td className="px-2 py-1.5 text-right text-muted-foreground tabular-nums">
              <ReadOn side={limit.free ?? limit.extra} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The day a limit was read, linked to the fab's page it came from. */
function ReadOn({ side }: { readonly side: FabLimitSide | null | undefined }) {
  const gt = useGT();
  if (!side?.fetched) return "—";
  const source = webSource(side);
  const worked = side.confidence !== "published";
  const title = worked ? gt`Worked out from the fab's page` : undefined;
  const text = `${side.fetched}${worked ? "*" : ""}`;
  return source ? (
    <a
      href={source}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      className="whitespace-nowrap underline-offset-2 hover:underline"
    >
      {text}
    </a>
  ) : (
    <span title={title} className="whitespace-nowrap">
      {text}
    </span>
  );
}
