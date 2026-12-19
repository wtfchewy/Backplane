/** The frame, states and words every design panel shares. */
import { useGT } from "gt-react";
import { CircleAlertIcon, SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import { DiffPanelShell } from "~/components/DiffPanelShell";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";

import { HARDWARE_VIEW_META } from "../viewers/hardwareViewMeta";
import type { DesignPanelId, Drawing } from "@t3tools/backplane/views";
import type { Tone } from "@t3tools/backplane/hardware/model";

/** What a panel can do outside itself. */
export interface DesignActions {
  /** Opens a drawing with `refs` lit, looking at `box` when there is one. */
  readonly show: (
    view: Drawing,
    refs: ReadonlyArray<string>,
    box?: readonly [number, number, number, number] | null,
  ) => void;
  readonly openPanel: (panel: DesignPanelId) => void;
  /** Opens a file of the project beside the thread. */
  readonly openFile: (path: string) => void;
  /** Sends a message to the thread's agent; into the composer before the thread has started. */
  readonly tellAgent: (text: string) => void;
  /** Puts words into the composer for the person to finish. */
  readonly draft: (text: string) => void;
}

export interface DesignPanelProps<T> {
  readonly thread: string;
  readonly project: string;
  readonly value: T;
  readonly act: DesignActions;
}

export const TONE_TEXT: Record<Tone, string> = {
  ok: "text-success-foreground",
  warn: "text-warning-foreground",
  bad: "text-destructive-foreground",
  quiet: "text-muted-foreground",
};

export const TONE_DOT: Record<Tone, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
  quiet: "bg-muted-foreground/50",
};

export function PanelFrame(props: {
  readonly title: string;
  readonly note?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <DiffPanelShell
      mode="embedded"
      header={
        <>
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="shrink-0 px-1 font-medium text-sm">{props.title}</span>
            <span className="min-w-0 truncate text-muted-foreground text-xs">{props.note}</span>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">{props.actions}</div>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col">{props.children}</div>
    </DiffPanelShell>
  );
}

export function PanelMessage(props: {
  readonly panel: DesignPanelId;
  readonly title: string;
  readonly text?: string | undefined;
  readonly failed?: boolean;
}) {
  const Icon = props.failed ? CircleAlertIcon : HARDWARE_VIEW_META[props.panel].icon;
  return (
    <Empty size="compact">
      <EmptyMedia variant="icon">
        <Icon />
      </EmptyMedia>
      <EmptyHeader>
        <EmptyTitle>{props.title}</EmptyTitle>
        {props.text ? <EmptyDescription>{props.text}</EmptyDescription> : null}
      </EmptyHeader>
    </Empty>
  );
}

export function PanelWaiting({ text }: { readonly text: string }) {
  return (
    <div
      role="status"
      className="flex flex-1 items-center justify-center gap-2 text-muted-foreground text-sm"
    >
      <Spinner className="size-4" />
      {text}
    </div>
  );
}

export function SearchBox(props: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onEnter?: () => void;
}) {
  return (
    <InputGroup>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        size="sm"
        type="search"
        aria-label={props.label}
        placeholder={props.label}
        value={props.value}
        onChange={(event) => props.onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) props.onEnter?.();
        }}
      />
    </InputGroup>
  );
}

/** A pressable row of a list, which opens what is under it. */
export function ListRow(props: {
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly quiet?: boolean;
  readonly summary: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <li className={cn("rounded-lg", props.open && "bg-accent/50")}>
      <button
        type="button"
        aria-expanded={props.open}
        onClick={props.onToggle}
        className={cn(
          "flex w-full min-w-0 items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
          props.quiet && "opacity-60",
        )}
      >
        {props.summary}
      </button>
      {props.open ? <div className="px-2 pb-2.5">{props.children}</div> : null}
    </li>
  );
}

/** Numbers across the top of a panel. */
export function Figures(props: {
  readonly items: ReadonlyArray<{
    readonly label: string;
    readonly value: string;
    readonly tone?: Tone;
  }>;
}) {
  return (
    <dl className="grid shrink-0 grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-px border-b border-border/60 bg-border/60">
      {props.items.map((item) => (
        <div key={item.label} className="flex flex-col-reverse bg-background px-3 py-2">
          <dt className="truncate text-muted-foreground text-xs">{item.label}</dt>
          <dd
            className={cn(
              "truncate font-medium text-sm tabular-nums",
              item.tone && TONE_TEXT[item.tone],
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Where a press stands: its result or refusal, under what was pressed. */
export function PressNote(props: { readonly text: string | null; readonly failed?: boolean }) {
  const gt = useGT();
  if (props.text === null) return null;
  return (
    <p
      role={props.failed ? "alert" : "status"}
      className={cn("text-xs", props.failed ? TONE_TEXT.bad : TONE_TEXT.quiet)}
    >
      {props.text || gt`Working…`}
    </p>
  );
}
