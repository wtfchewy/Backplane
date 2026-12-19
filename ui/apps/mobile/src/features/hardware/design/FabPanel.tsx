/** What the project's fab can make, how the board compares, and the design review. */
import {
  dayOf,
  webSource,
  type FabLimitSide,
  type FabValue,
  type Tone,
} from "@t3tools/backplane/hardware/model";
import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { ListSection } from "../../../components/ui/ListSection";
import { cn } from "../../../lib/cn";
import { tryOpenWebLink } from "../../../lib/openExternalUrl";
import { LatestRelease } from "./LatestRelease";
import { CardRow, PanelList, PanelNote, PressNote, ToneDot, type DesignPanelProps } from "./parts";
import { usePress } from "./usePress";

/** Reading the fab's pages, or reviewing a whole design, takes minutes. */
const FAB_TIMEOUT_MS = 10 * 60_000;
const MOST_CHANGES = 12;

type Limit = NonNullable<FabValue["limits"]>[number];
type MakeButton = (label: string, onPress: () => void) => ReactNode;

export function FabPanel({ page, hub, thread, project, value, act }: DesignPanelProps<FabValue>) {
  const gt = useGT();
  const { busy, text, failed, press } = usePress();
  if (value.error) {
    return <PanelNote page={page} title={gt`Could not read the fab's limits`} text={value.error} />;
  }
  const send = (action: string, more: Record<string, unknown> = {}) =>
    press(async () => {
      await hub.call("fab.profile", { project, pro: project, action, ...more }, FAB_TIMEOUT_MS);
      return null;
    });
  const button: MakeButton = (label, onPress) => (
    <Button size="compact" label={label} disabled={busy} onPress={onPress} />
  );
  const limits = value.limits ?? [];
  return (
    <PanelList
      page={page}
      bar={{
        subtitle: [value.fab?.toUpperCase(), value.board].filter(Boolean).join(" · "),
        actions: [
          {
            accessibilityLabel: gt`Read the fab's pages again`,
            icon: "arrow.clockwise",
            loading: busy,
            onPress: () => send("refresh"),
          },
        ],
      }}
      rows={limits}
      keyOf={(limit) => limit.key}
      header={
        <>
          <ListSection>
            <ReviewRow value={value} button={button} onReview={() => send("review")} act={act} />
            <ProfileRows value={value} button={button} send={send} />
          </ListSection>
          <PressNote text={text} failed={failed} />
          <LatestRelease hub={hub} thread={thread} openFile={act.openFile} />
          {limits.length > 0 ? (
            <Text textRole="footnote" className="px-2 font-t3-medium text-foreground-muted">
              {gt`Limits`}
            </Text>
          ) : null}
        </>
      }
      renderRow={(limit, index) => (
        <CardRow first={index === 0} last={index === limits.length - 1}>
          <LimitRow limit={limit} />
        </CardRow>
      )}
    />
  );
}

const rulesOf = (state: string | undefined) =>
  state === "current" || state === "stale" || state === "none" ? state : "noproject";

function Row(props: {
  readonly tone: Tone;
  readonly text: string;
  readonly note?: string;
  readonly first?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <View
      className={cn("flex-row gap-3 px-4 py-3", !props.first && "border-t border-border-subtle")}
    >
      <View className="pt-2">
        <ToneDot tone={props.tone} />
      </View>
      <View className="min-w-0 flex-1 gap-2">
        <Text textRole="body">{props.text}</Text>
        {props.note ? (
          <Text textRole="footnote" className="text-foreground-muted">
            {props.note}
          </Text>
        ) : null}
        {props.children ? <View className="flex-row flex-wrap gap-2">{props.children}</View> : null}
      </View>
    </View>
  );
}

function ProfileRows(props: {
  readonly value: FabValue;
  readonly button: MakeButton;
  readonly send: (action: string, more?: Record<string, unknown>) => void;
}) {
  const gt = useGT();
  const { value, button, send } = props;
  const rules = rulesOf(value.drc?.state);
  const { stackup, changed = [] } = value;
  const proposed = stackup?.by === "proposed";
  return (
    <>
      {rules === "noproject" ? null : rules === "current" ? (
        <Row tone="ok" text={gt`The board's design rules have this fab's limits`} />
      ) : (
        <Row
          tone="warn"
          text={
            rules === "stale"
              ? gt`The board's design rules have older limits of this fab`
              : gt`The board's design rules do not have this fab's limits`
          }
        >
          {button(rules === "stale" ? gt`Update the rules` : gt`Add to the rules`, () =>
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
      {changed.length > 0 ? (
        <Row
          tone="warn"
          text={gt`The fab changed its limits since you last looked`}
          note={changed.slice(0, MOST_CHANGES).join("\n")}
        >
          {button(gt`Mark as seen`, () => send("seen"))}
        </Row>
      ) : null}
    </>
  );
}

function ReviewRow({
  value,
  button,
  onReview,
  act,
}: Pick<DesignPanelProps<FabValue>, "value" | "act"> & {
  readonly button: MakeButton;
  readonly onReview: () => void;
}) {
  const gt = useGT();
  const { review } = value;
  if (review?.running) return <Row first tone="quiet" text={gt`Reviewing the design…`} />;
  const { at, counts, judge } = review ?? {};
  const { tellAgent } = act;
  if (!at) {
    return (
      <Row first tone="quiet" text={gt`This design has not been reviewed yet`}>
        {button(gt({ context: "verb, reviews a hardware design" })`Review`, onReview)}
      </Row>
    );
  }
  const errors = counts?.error ?? 0;
  const warnings = counts?.warning ?? 0;
  return (
    <Row
      first
      tone={errors > 0 ? "bad" : warnings > 0 ? "warn" : "ok"}
      text={gt`Design review: ${{ errors }} to fix, ${{ warnings }} to look at`}
      note={dayOf(at > 1e11 ? at / 1000 : at)}
    >
      {button(gt`See findings`, () => act.openPanel("checks"))}
      {judge && tellAgent ? button(gt`Check datasheets`, () => tellAgent(judge)) : null}
      {button(gt`Review again`, onReview)}
    </Row>
  );
}

function LimitRow({ limit }: { readonly limit: Limit }) {
  const gt = useGT();
  return (
    <View className="gap-1 px-4 py-3">
      <View className="flex-row items-baseline gap-3">
        <Text
          textRole="body"
          className={cn(
            "min-w-0 flex-1",
            limit.changed && "text-warning-foreground",
            limit.inherited && "text-foreground-muted",
          )}
        >
          {limit.label}
        </Text>
        <Text textRole="body" className="tabular-nums">
          {limit.free?.text || "—"}
        </Text>
      </View>
      {limit.extra?.text ? (
        <Text textRole="footnote" className="tabular-nums text-foreground-muted">
          {gt`Costs more: ${{ limit: limit.extra.text }}`}
        </Text>
      ) : null}
      {[limit.free?.note, limit.extra?.note].filter(Boolean).map((note) => (
        <Text key={note} textRole="footnote" className="text-foreground-muted">
          {note}
        </Text>
      ))}
      <ReadOn side={limit.free ?? limit.extra} />
    </View>
  );
}

/** The day a limit was read, linked to the fab's page it came from. */
function ReadOn({ side }: { readonly side: FabLimitSide | null | undefined }) {
  const gt = useGT();
  if (!side?.fetched) return null;
  const source = webSource(side);
  const day = side.fetched;
  const text =
    side.confidence === "published"
      ? gt`Read on ${{ day }}`
      : gt`Worked out from the fab's page on ${{ day }}`;
  return source ? (
    <Text
      textRole="footnote"
      accessibilityRole="link"
      className="text-primary-text"
      onPress={() => void tryOpenWebLink(source)}
    >
      {text}
    </Text>
  ) : (
    <Text textRole="footnote" className="text-foreground-muted">
      {text}
    </Text>
  );
}
