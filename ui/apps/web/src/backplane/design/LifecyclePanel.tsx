/** Whether the project's parts are still made and in stock, and how that has moved. */
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";

import { useLiveHub } from "../viewers/useHardwareViews";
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
import {
  Figures,
  ListRow,
  PanelFrame,
  PanelMessage,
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

export function LifecyclePanel({ project, value }: DesignPanelProps<LifeValue>) {
  const gt = useGT();
  const [picked, setPicked] = useState<string | null>(null);
  const counts = value.counts;
  const parts = value.parts ?? [];
  const count = (n: number | undefined, tone: Tone) => ({
    value: String(n ?? 0),
    ...((n ?? 0) > 0 ? { tone } : {}),
  });
  return (
    <PanelFrame
      title={gt`Part lifecycle`}
      note={value.since ? gt`followed since ${{ day: dayOf(value.since) }}` : null}
    >
      {parts.length === 0 ? (
        <PanelMessage
          panel="life"
          title={gt`No parts to follow yet`}
          text={gt`Give the lines of the bill of materials a part number, and Backplane follows their stock, price and status from then on.`}
        />
      ) : (
        <>
          <Figures
            items={[
              { label: gt`Active`, ...count(counts?.active, "ok") },
              { label: gt`Not for new designs`, ...count(counts?.nrnd, "warn") },
              { label: gt`End of life`, ...count(counts?.eol, "bad") },
              { label: gt`Unknown`, ...count(counts?.unknown, "quiet") },
            ]}
          />
          <div
            className="min-h-0 flex-1 overflow-y-auto p-2"
            data-workspace-focus-default
            tabIndex={-1}
          >
            <div className="mb-2 grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3 px-2 py-1">
              <Trend
                label={gt`Parts for one board`}
                points={value.bom?.cost ?? []}
                words={dollars}
              />
              <Trend
                label={gt`Lines in stock`}
                points={value.bom?.instock ?? []}
                words={(n) => `${Math.round(n)}/${value.bom?.lines ?? 0}`}
              />
            </div>
            <ul>
              {parts.map((part) => (
                <PartRow
                  key={part.key}
                  part={part}
                  project={project}
                  open={part.key === picked}
                  onToggle={() => setPicked(part.key === picked ? null : part.key)}
                />
              ))}
            </ul>
          </div>
        </>
      )}
    </PanelFrame>
  );
}

/** A line of readings over time with its latest value; nothing until there is a reading. */
function Trend(props: {
  readonly label: string;
  readonly points: ReadonlyArray<Point>;
  readonly words: (value: number) => string;
}) {
  const last = props.points.at(-1);
  if (!last) return null;
  const first = props.points[0]!;
  return (
    <figure className="min-w-0 text-xs">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2">
        <span className="truncate text-muted-foreground">{props.label}</span>
        <span className="font-medium tabular-nums">{props.words(last[1])}</span>
      </figcaption>
      {props.points.length < 2 ? null : (
        <>
          <svg
            aria-hidden
            viewBox={`-2 -2 ${WIDTH + 4} ${HEIGHT + 4}`}
            preserveAspectRatio="none"
            className="h-10 w-full overflow-visible text-info"
          >
            <path
              d={sparkline(props.points, WIDTH, HEIGHT)}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="mt-0.5 flex justify-between text-muted-foreground tabular-nums">
            <span>{dayOf(first[0])}</span>
            <span>{dayOf(last[0])}</span>
          </div>
        </>
      )}
    </figure>
  );
}

function PartRow(props: {
  readonly part: LifePart;
  readonly project: string;
  readonly open: boolean;
  readonly onToggle: () => void;
}) {
  const wordsOf = useWords();
  const { part } = props;
  const status = wordsOf(part.lifecycle);
  return (
    <ListRow
      open={props.open}
      onToggle={props.onToggle}
      summary={
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{part.mpn || part.key}</span>
            <span className="block truncate text-muted-foreground text-xs">
              {refsText(part.refs ?? [])}
            </span>
          </span>
          <span className="shrink-0 text-right text-xs">
            <span className={cn("block", TONE_TEXT[status.tone])}>{status.text}</span>
            <span className="block text-muted-foreground tabular-nums">
              {[
                typeof part.stock === "number" && part.stock >= 0 ? shortCount(part.stock) : "",
                typeof part.price === "number" ? dollars(part.price) : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </>
      }
    >
      {props.open ? <PartHistory project={props.project} part={part.key} /> : null}
    </ListRow>
  );
}

const pointsOf = (samples: ReadonlyArray<LifeSample>, field: "stock" | "price") =>
  samples.flatMap((sample): ReadonlyArray<Point> => {
    const value = sample[field];
    return sample.at === undefined || typeof value !== "number" || value < 0
      ? []
      : [[sample.at, value]];
  });

function PartHistory({ project, part }: { readonly project: string; readonly part: string }) {
  const gt = useGT();
  const hub = useLiveHub();
  const [samples, setSamples] = useState<ReadonlyArray<LifeSample> | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the part's history from the hub when it is opened
  useEffect(() => {
    if (!hub) return;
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
  if (samples === null) {
    return <p className="text-muted-foreground text-xs">{gt`Reading its history…`}</p>;
  }
  if (samples.length === 0) {
    return <p className="text-muted-foreground text-xs">{gt`No reading of this part yet.`}</p>;
  }
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
      <Trend label={gt`Stock`} points={pointsOf(samples, "stock")} words={shortCount} />
      <Trend label={gt`Price`} points={pointsOf(samples, "price")} words={dollars} />
    </div>
  );
}
