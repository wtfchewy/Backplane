/** How full the thread's context is, and what its account has left. */
import { useGT } from "gt-react";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import {
  contextLine,
  type PauseButton,
  pressPause,
  type ThreadUsage,
} from "@t3tools/backplane/threadPanels";
import { useLiveHub } from "../viewers/useHardwareViews";
import { showRefusal } from "./failed";
import { useThreadPanel } from "./useThreadPanel";

type Tone = string;

const barColor = (tone: Tone) =>
  tone === "bad" ? "bg-destructive" : tone ? "bg-warning" : "bg-info";

function Meter(props: {
  readonly label: string;
  readonly value: string;
  /** Null draws no bar. */
  readonly percent: number | null;
  readonly tone: Tone;
  readonly note?: string;
}) {
  return (
    <div className="flex flex-col gap-1 px-2.5 py-1.5" title={props.note || undefined}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-foreground/80">{props.label}</span>
        <span className="text-muted-foreground tabular-nums">{props.value}</span>
      </div>
      {props.percent === null ? null : (
        <div
          role="meter"
          aria-label={props.label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={props.percent}
          className="h-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn("h-full rounded-full", barColor(props.tone))}
            style={{ width: `${Math.min(100, Math.max(0, props.percent))}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function UsageSection({ thread }: { readonly thread: string }) {
  const gt = useGT();
  const hub = useLiveHub();
  const { value, refresh } = useThreadPanel<ThreadUsage>("thread.usage", thread);
  const context = value?.usage?.ctx;
  const windows = (value?.combo?.windows ?? []).filter((window) => window.applies);
  const budget = value?.usage?.budget;
  if (!context && !budget && windows.length === 0) return null;
  const press = (button: PauseButton) =>
    hub &&
    void pressPause(hub, thread, "budget", button).then(
      refresh,
      showRefusal(gt`The limit did not change`),
    );
  return (
    <ThreadDetailsSection headingId="thread-details-usage-heading" title={gt`Usage`}>
      <div className="flex flex-col">
        {context ? (
          <Meter
            label={gt`Context`}
            value={contextLine(context)}
            percent={context.pct}
            tone={context.tone}
          />
        ) : null}
        {budget ? (
          <>
            <Meter
              label={gt`Task budget`}
              value={gt`${{ spent: budget.spent }} of ${{ limit: budget.limit }}`}
              percent={Math.round(budget.frac * 100)}
              tone={budget.reached ? "bad" : ""}
            />
            <div className="flex flex-wrap gap-1 px-1.5 pb-1">
              {budget.buttons.map((button) => (
                <Button key={button.action} size="xs" variant="ghost" onClick={() => press(button)}>
                  {button.label}
                </Button>
              ))}
            </div>
          </>
        ) : null}
        {windows.map((window) => (
          <Meter
            key={window.label}
            label={window.label}
            value={
              window.resets
                ? gt`${{ left: window.left }}% left, resets ${{ time: window.resets }}`
                : gt`${{ left: window.left }}% left`
            }
            percent={100 - window.left}
            tone={window.tone}
          />
        ))}
      </div>
    </ThreadDetailsSection>
  );
}
