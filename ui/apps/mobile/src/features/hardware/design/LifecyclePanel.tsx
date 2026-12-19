/** Whether the project's parts are still made and in stock, and how that has moved. */
import {
  dayOf,
  dollars,
  refsText,
  shortCount,
  sparkline,
  type LifePart,
  type LifeSample,
  type LifeValue,
  type Tone,
} from "@t3tools/backplane/hardware/model";
import type { HubConnection } from "@t3tools/backplane/hub";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { AppText as Text } from "../../../components/ui/AppText";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import {
  CardRow,
  Figures,
  OpenRow,
  PanelList,
  PanelNote,
  TONE_TEXT,
  type DesignPanelProps,
} from "./parts";

const WIDTH = 240;
const HEIGHT = 40;

type Point = readonly [number, number];

function useWords() {
  const gt = useGT();
  return (status: string | undefined): { readonly text: string; readonly tone: Tone } => {
    if (status === "active") return { text: gt`Active`, tone: "ok" };
    if (status === "nrnd") return { text: gt`Not for new designs`, tone: "warn" };
    if (status === "eol") return { text: gt`End of life`, tone: "bad" };
    return { text: gt`Unknown`, tone: "quiet" };
  };
}

export function LifecyclePanel({ page, hub, project, value }: DesignPanelProps<LifeValue>) {
  const gt = useGT();
  const [picked, setPicked] = useState<string | null>(null);
  const { counts } = value;
  const parts = value.parts ?? [];
  if (parts.length === 0) {
    return (
      <PanelNote
        page={page}
        title={gt`No parts to follow yet`}
        text={gt`Give the lines of the bill of materials a part number, and Backplane follows their stock, price and status from then on.`}
      />
    );
  }
  const count = (n: number | undefined, tone: Tone) => ({
    value: String(n ?? 0),
    ...((n ?? 0) > 0 ? { tone } : {}),
  });
  return (
    <PanelList
      page={page}
      bar={value.since ? { subtitle: gt`Followed since ${{ day: dayOf(value.since) }}` } : {}}
      rows={parts}
      keyOf={(part) => part.key}
      extra={picked}
      header={
        <>
          <Figures
            items={[
              { label: gt`Active`, ...count(counts?.active, "ok") },
              { label: gt`Not for new designs`, ...count(counts?.nrnd, "warn") },
              { label: gt`End of life`, ...count(counts?.eol, "bad") },
              { label: gt`Unknown`, ...count(counts?.unknown, "quiet") },
            ]}
          />
          <View className="gap-4 px-2">
            <Trend label={gt`Parts for one board`} points={value.bom?.cost ?? []} words={dollars} />
            <Trend
              label={gt`Lines in stock`}
              points={value.bom?.instock ?? []}
              words={(n) => `${Math.round(n)}/${value.bom?.lines ?? 0}`}
            />
          </View>
        </>
      }
      renderRow={(part, index) => (
        <CardRow first={index === 0} last={index === parts.length - 1}>
          <PartRow
            part={part}
            hub={hub}
            project={project}
            open={part.key === picked}
            onToggle={() => setPicked(part.key === picked ? null : part.key)}
          />
        </CardRow>
      )}
    />
  );
}

/** A line of readings over time with its latest value; nothing until there is a reading. */
function Trend(props: {
  readonly label: string;
  readonly points: ReadonlyArray<Point>;
  readonly words: (value: number) => string;
}) {
  const { themeVariables } = useAppearancePreferences();
  const last = props.points.at(-1);
  if (!last) return null;
  const first = props.points[0]!;
  return (
    <View accessible accessibilityLabel={`${props.label}: ${props.words(last[1])}`}>
      <View className="mb-1 flex-row items-baseline justify-between gap-2">
        <Text textRole="footnote" className="shrink text-foreground-muted">
          {props.label}
        </Text>
        <Text textRole="footnote" className="font-t3-medium tabular-nums">
          {props.words(last[1])}
        </Text>
      </View>
      {props.points.length < 2 ? null : (
        <>
          <Svg
            width="100%"
            height={HEIGHT}
            viewBox={`-2 -2 ${WIDTH + 4} ${HEIGHT + 4}`}
            preserveAspectRatio="none"
          >
            <Path
              d={sparkline(props.points, WIDTH, HEIGHT)}
              fill="none"
              stroke={themeVariables["--color-primary-text"]}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          </Svg>
          <View className="mt-0.5 flex-row justify-between">
            {[first, last].map(([at], index) => (
              <Text key={index} textRole="caption" className="tabular-nums text-foreground-muted">
                {dayOf(at)}
              </Text>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function PartRow(props: {
  readonly part: LifePart;
  readonly hub: HubConnection;
  readonly project: string;
  readonly open: boolean;
  readonly onToggle: () => void;
}) {
  const wordsOf = useWords();
  const { part } = props;
  const status = wordsOf(part.lifecycle);
  const name = part.mpn || part.key;
  const figures = [
    typeof part.stock === "number" && part.stock >= 0 ? shortCount(part.stock) : "",
    typeof part.price === "number" ? dollars(part.price) : "",
  ].filter(Boolean);
  return (
    <OpenRow
      label={[name, status.text, ...figures].join(", ")}
      open={props.open}
      onToggle={props.onToggle}
      summary={
        <>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text textRole="body" numberOfLines={1}>
              {name}
            </Text>
            <Text textRole="footnote" numberOfLines={1} className="text-foreground-muted">
              {refsText(part.refs ?? [])}
            </Text>
          </View>
          <View className="shrink-0 items-end gap-0.5">
            <Text textRole="footnote" className={TONE_TEXT[status.tone]}>
              {status.text}
            </Text>
            <Text textRole="footnote" className="tabular-nums text-foreground-muted">
              {figures.join(" · ")}
            </Text>
          </View>
        </>
      }
    >
      <PartHistory hub={props.hub} project={props.project} part={part.key} />
    </OpenRow>
  );
}

const pointsOf = (samples: ReadonlyArray<LifeSample>, field: "stock" | "price") =>
  samples.flatMap((sample): ReadonlyArray<Point> => {
    const value = sample[field];
    return sample.at === undefined || typeof value !== "number" || value < 0
      ? []
      : [[sample.at, value]];
  });

function PartHistory(props: {
  readonly hub: HubConnection;
  readonly project: string;
  readonly part: string;
}) {
  const gt = useGT();
  const { hub, project, part } = props;
  const [samples, setSamples] = useState<ReadonlyArray<LifeSample> | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the part's history from the hub when it is opened
  useEffect(() => {
    let current = true;
    void hub
      .call<{ readonly samples?: ReadonlyArray<LifeSample> }>("mgmt.life.part", {
        project,
        key: part,
      })
      .then(
        (reply) => current && setSamples(reply.samples ?? []),
        () => current && setSamples([]),
      );
    return () => {
      current = false;
    };
  }, [hub, project, part]);
  if (samples === null || samples.length === 0) {
    return (
      <Text textRole="footnote" className="text-foreground-muted">
        {samples === null ? gt`Reading its history…` : gt`No reading of this part yet.`}
      </Text>
    );
  }
  return (
    <View className="gap-4">
      <Trend label={gt`Stock`} points={pointsOf(samples, "stock")} words={shortCount} />
      <Trend label={gt`Price`} points={pointsOf(samples, "price")} words={dollars} />
    </View>
  );
}
