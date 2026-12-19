/** Draws the hub's settings rows with the app's own settings components. */
import { useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, CircleIcon, CopyIcon, PuzzleIcon } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";

import {
  SettingResetButton,
  SettingsRow,
  SettingsSection,
} from "~/components/settings/settingsLayout";
import { SecretInput } from "~/components/settings/SecretInput";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "~/components/ui/combobox";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectButton,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";

import {
  choiceLabel,
  cardButtons,
  controlsOf,
  hubRowId,
  type FleetItem,
  type HubButton,
  type HubField,
  type HubRow,
  type HubSection,
  type HubTone,
} from "@t3tools/backplane/settingsRows";

export interface HubRowActions {
  /** Where rows are found by a search: their page. */
  readonly page: string;
  readonly pending: string | null;
  readonly typed: Readonly<Record<string, string>>;
  readonly type: (name: string, text: string) => void;
  readonly press: (button: HubButton, row: HubRow) => void;
}

const RowActions = createContext<HubRowActions | null>(null);
export const HubRowActionsProvider = RowActions.Provider;

function useRowActions(): HubRowActions {
  const actions = useContext(RowActions);
  if (!actions) throw new Error("A hub row is drawn outside its page.");
  return actions;
}

const TONE_TEXT: Readonly<Record<string, string>> = {
  ok: "text-success-foreground",
  warn: "text-warning-foreground",
  bad: "text-destructive-foreground",
};

const badgeVariant = (tone: HubTone | undefined) =>
  tone === "ok"
    ? ("success" as const)
    : tone === "warn"
      ? ("warning" as const)
      : tone === "bad"
        ? ("error" as const)
        : tone === "busy"
          ? ("info" as const)
          : ("secondary" as const);

const DANGEROUS = /^(remove|delete|revoke|sign out|forget|unlink|disconnect|drop)\b/i;

function ActionButton(props: {
  readonly button: HubButton;
  readonly row: HubRow;
  readonly prominent?: boolean;
}) {
  const { pending, press } = useRowActions();
  const { button, row } = props;
  const busy = pending === `${button.action}\u001f${button.value}`;
  return (
    <Button
      size="sm"
      variant={
        DANGEROUS.test(button.label)
          ? "destructive-outline"
          : (props.prominent ?? (button.on === true && button.action !== "setting"))
            ? "default"
            : "outline"
      }
      disabled={pending !== null || button.disabled === true}
      onClick={() => press(button, row)}
    >
      {busy ? <Spinner className="size-3.5" /> : null}
      {button.label}
    </Button>
  );
}

function FieldInput(props: { readonly field: HubField; readonly row: HubRow }) {
  const { field, row } = props;
  const { typed, type, press, pending } = useRowActions();
  const value = typed[field.name] ?? field.value ?? "";
  const label = [row.label, field.hint].filter(Boolean).join(": ");
  // Return in a box presses the row's own first button, such as Save.
  const submit = row.buttons?.[0];
  const shared = {
    value,
    size: "sm" as const,
    placeholder: field.hint ?? "",
    "aria-label": label,
    disabled: pending !== null,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== "Enter" || event.nativeEvent.isComposing || !submit) return;
      event.preventDefault();
      press(submit, row);
    },
    className: field.w ? "w-24" : "w-full @min-[32rem]/settings-row:w-56",
  };
  return field.secret ? (
    <SecretInput {...shared} onChange={(event) => type(field.name, event.target.value)} />
  ) : (
    <Input {...shared} nativeInput onChange={(event) => type(field.name, event.target.value)} />
  );
}

/** One of a long list, such as a time zone. */
function SearchedSelect({ row }: { readonly row: HubRow }) {
  const gt = useGT();
  const { press } = useRowActions();
  const [query, setQuery] = useState("");
  const select = row.select!;
  const needle = query.trim().toLowerCase();
  const found = needle
    ? select.options.filter((option) => option.label.toLowerCase().includes(needle))
    : select.options;
  const values = found.slice(0, 80).map((option) => option.value);
  const labels = new Map(select.options.map((option) => [option.value, option.label]));
  return (
    <Combobox
      items={values}
      filteredItems={values}
      autoHighlight
      value={select.current}
      onOpenChange={() => setQuery("")}
      onValueChange={(next) => {
        if (typeof next === "string" && next !== select.current) {
          press({ label: "", action: select.action, value: next }, row);
        }
      }}
    >
      <ComboboxTrigger aria-label={row.label} render={<SelectButton size="sm" />}>
        {select.currentLabel || labels.get(select.current) || select.current}
      </ComboboxTrigger>
      <ComboboxPopup align="end" className="flex w-72 flex-col">
        <ComboboxSearchInput
          placeholder={select.placeholder ?? gt`Search…`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ComboboxEmpty>{gt`Nothing found.`}</ComboboxEmpty>
        <ComboboxList className="max-h-72">
          {values.map((value, index) => (
            <ComboboxItem key={value} index={index} value={value}>
              {labels.get(value)}
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}

function ChoiceControl(props: {
  readonly row: HubRow;
  readonly current: HubButton;
  readonly choices: ReadonlyArray<HubButton>;
}) {
  const { press, pending } = useRowActions();
  const { row, current, choices } = props;
  const pick = (value: unknown) => {
    const button = choices.find((choice) => choice.value === value);
    if (button && button !== current) press(button, row);
  };
  if (choices.length <= 3 && choices.every((choice) => choice.label.length <= 16)) {
    return (
      <ToggleGroup
        aria-label={row.label}
        value={[current.value]}
        onValueChange={(next) => pick(next[0])}
        disabled={pending !== null}
      >
        {choices.map((choice) => (
          <Toggle key={choice.value} value={choice.value}>
            {choiceLabel(choice)}
          </Toggle>
        ))}
      </ToggleGroup>
    );
  }
  return (
    <Select value={current.value} onValueChange={pick} disabled={pending !== null}>
      <SelectTrigger size="sm" className="w-40" aria-label={row.label}>
        <SelectValue>{choiceLabel(current)}</SelectValue>
      </SelectTrigger>
      <SelectPopup align="end" alignItemWithTrigger={false}>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value} disabled={choice.disabled === true}>
            {choiceLabel(choice)}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

function RowControl({ row }: { readonly row: HubRow }) {
  const { press, pending } = useRowActions();
  const fields = row.fields ?? [];
  // A long list is picked from its menu; the row's buttons would only repeat a few of its values.
  const buttons = row.select ? [] : (row.buttons ?? []);
  const controls = controlsOf(buttons);
  if (fields.length === 0 && buttons.length === 0 && !row.select) return null;
  return (
    <div className="flex w-full max-w-xl flex-wrap items-center gap-2 @min-[32rem]/settings-row:justify-end">
      {row.select ? <SearchedSelect row={row} /> : null}
      {fields.map((field) => (
        <FieldInput key={field.name} field={field} row={row} />
      ))}
      {controls.kind === "choice" ? (
        <ChoiceControl row={row} current={controls.current} choices={controls.choices} />
      ) : null}
      {controls.extra.map((button) => (
        <ActionButton
          key={`${button.action}:${button.value}:${button.label}`}
          button={button}
          row={row}
        />
      ))}
      {controls.kind === "switch" ? (
        <Switch
          checked={controls.on}
          disabled={pending !== null}
          onCheckedChange={() => press(controls.press, row)}
          aria-label={row.label ?? ""}
        />
      ) : null}
    </div>
  );
}

function QrCode({ lines }: { readonly lines: ReadonlyArray<string> }) {
  const gt = useGT();
  // Dark on white with the four empty modules around it that scanners need, in either theme.
  const size = lines.length + 8;
  const path = lines
    .flatMap((line, y) =>
      [...line].map((cell, x) => (cell === "1" ? `M${x + 4} ${y + 4}h1v1h-1z` : "")),
    )
    .join("");
  return (
    <svg
      role="img"
      aria-label={gt`QR code`}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-44 shrink-0 rounded-lg"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

function CopyButton({ text }: { readonly text: string }) {
  const gt = useGT();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="icon-micro"
      variant="ghost-muted"
      aria-label={gt`Copy`}
      onClick={() => {
        void writeTextToClipboard(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1_500);
        });
      }}
    >
      {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
    </Button>
  );
}

/** Where a sign-in, an install or a machine stands. A phase this does not know has no badge. */
function usePhase(row: HubRow): { readonly text: string; readonly tone: HubTone } | null {
  const gt = useGT();
  const phases: Readonly<Record<string, readonly [string, HubTone]>> = row.vmId
    ? {
        available: [gt`Available`, "dim"],
        connecting: [gt`Connecting`, "warn"],
        failed: [gt`Failed`, "bad"],
        paired: [gt`Paired`, "ok"],
      }
    : row.provider
      ? {
          absent: [gt`Not installed`, "dim"],
          installing: [gt`Installing`, "warn"],
          installed: [gt`Installed`, "dim"],
          "signing-in": [gt`Signing in`, "warn"],
          oauth: [gt`Waiting for browser`, "warn"],
          "device-code": [gt`Waiting for browser`, "warn"],
          verifying: [gt`Verifying`, "warn"],
          "signed-in": [gt`Signed in`, "ok"],
          failed: [gt`Failed`, "bad"],
        }
      : { retrying: [gt`Reconnecting`, "warn"] };
  const found = row.phase ? phases[row.phase] : undefined;
  return found ? { text: found[0], tone: found[1] } : null;
}

function Note({ row, text }: { readonly row: HubRow; readonly text: string }) {
  return (
    <span className={cn("whitespace-pre-line break-words", TONE_TEXT[row.tone ?? ""])}>
      {text}
      {row.copy ? (
        <span className="ms-1 inline-flex align-middle">
          <CopyButton text={row.copy} />
        </span>
      ) : null}
    </span>
  );
}

function RowDetails({ row }: { readonly row: HubRow }) {
  const gt = useGT();
  const { press } = useRowActions();
  const phase = usePhase(row);
  const checks = row.readiness?.checks ?? [];
  const cost = row.costCard;
  const progress = row.progress;
  const parts: Array<ReactNode> = [];
  if (phase) {
    parts.push(
      <Badge key="phase" variant={badgeVariant(phase.tone)}>
        {phase.text}
      </Badge>,
    );
  }
  if (row.deviceCode && row.phase === "device-code") {
    parts.push(
      <div key="code" className="flex items-center gap-2">
        <code className="rounded-md border bg-background px-2 py-1 font-mono text-lg text-foreground">
          {row.deviceCode}
        </code>
        <CopyButton text={row.deviceCode} />
      </div>,
    );
  }
  for (const check of checks) {
    parts.push(
      <div key={`check:${check.label}`} className="flex flex-wrap items-center gap-2">
        {check.done === true ? (
          <CheckIcon className="size-3.5 text-success" />
        ) : (
          <CircleIcon className="size-3.5 text-muted-foreground" />
        )}
        <span>{check.label}</span>
        {(check.buttons ?? []).map((button) => (
          <ActionButton key={`${button.action}:${button.value}`} button={button} row={row} />
        ))}
      </div>,
    );
  }
  for (const [title, items] of [
    [gt`Moves`, row.readiness?.moves],
    [gt`Stays`, row.readiness?.stays],
  ] as const) {
    if (items?.length) {
      parts.push(
        <p key={title}>
          <span className="font-medium text-foreground">{title}: </span>
          {items.join(" · ")}
        </p>,
      );
    }
  }
  if (cost) {
    const value = (key: string) => cost.args?.find((arg) => arg.k === key)?.v;
    const money = (cents: number) =>
      new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: cost.currency || "USD",
        maximumFractionDigits: cents < 100 ? 3 : 2,
      }).format(cents / 100);
    parts.push(
      <p key="cost">
        {[
          cost.plan_name,
          value("cpu") ? gt`${{ cpu: value("cpu")! }} CPU` : "",
          value("memory") ? gt`${{ memory: value("memory")! }} GB` : "",
          cost.hourly_cents === undefined ? "" : gt`${{ price: money(cost.hourly_cents) }} an hour`,
          cost.monthly_estimate_cents === undefined
            ? ""
            : gt`about ${{ price: money(cost.monthly_estimate_cents) }} a month`,
        ]
          .filter(Boolean)
          .join(" · ")}
        <br />
        {gt`Billed by your hosting provider, not Backplane.`}
      </p>,
    );
  }
  if (progress !== undefined) {
    const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
    parts.push(
      <div
        key="progress"
        role="progressbar"
        aria-label={row.label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1 w-full max-w-sm overflow-hidden rounded-full bg-input"
      >
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>,
    );
  }
  if (row.sublink) {
    const link = row.sublink;
    parts.push(
      <Button
        key="sublink"
        size="xs"
        variant="link"
        className="px-0"
        onClick={() => press(link, row)}
      >
        {link.label}
      </Button>,
    );
  }
  return parts.length > 0 ? <div className="flex flex-col items-start gap-1.5">{parts}</div> : null;
}

function StepMark({ row }: { readonly row: HubRow }) {
  const gt = useGT();
  return row.step === "done" ? (
    <CheckIcon className="size-3.5 shrink-0 text-success" aria-label={gt`Done`} />
  ) : (
    <CircleIcon
      className={cn(
        "size-3.5 shrink-0 text-muted-foreground",
        row.phase === "failed" && "text-destructive",
      )}
      aria-label={gt`To do`}
    />
  );
}

/** A card with a tile, such as a skill or a tool server. It opens in place when it has details. */
function CardRow({ row }: { readonly row: HubRow }) {
  const { press, pending, page } = useRowActions();
  const buttons = cardButtons(row);
  const icon = typeof row.icon === "object" ? row.icon : undefined;
  const title = row.title || row.label || "";
  return (
    <div
      id={hubRowId(page, title)}
      tabIndex={-1}
      className={cn(
        "@container/card flex items-center gap-3 px-3 py-2.5 outline-none sm:px-4",
        row.open && "bg-muted/30",
      )}
    >
      {icon ? (
        <span
          aria-hidden
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white"
          style={{ backgroundColor: icon.bg }}
        >
          {icon.text}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          {row.press ? (
            <button
              type="button"
              className="min-w-0 cursor-pointer truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              aria-expanded={row.open === true}
              onClick={() => press({ label: title, ...row.press! }, row)}
            >
              {title}
            </button>
          ) : (
            <span className="min-w-0 truncate text-sm font-medium">{title}</span>
          )}
          {row.badge ? <Badge variant="outline">{row.badge}</Badge> : null}
          {row.pill && row.pill.text !== "On" && row.pill.text !== "Off" ? (
            <Badge variant={badgeVariant(row.pill.tone)}>{row.pill.text}</Badge>
          ) : null}
        </div>
        {row.sub && typeof row.sub === "string" ? (
          <p className={cn("text-xs text-muted-foreground", !row.open && "line-clamp-2")}>
            {row.sub}
          </p>
        ) : null}
        {row.meta ? <p className="text-xs text-muted-foreground/80">{row.meta}</p> : null}
        {(row.fields ?? []).map((field) => (
          <div key={field.name} className="pt-2">
            <FieldInput field={field} row={row} />
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {buttons.map((button) => (
          <ActionButton key={`${button.action}:${button.value}`} button={button} row={row} />
        ))}
        {row.toggle ? (
          <Switch
            checked={row.toggle.on}
            disabled={pending !== null}
            aria-label={title}
            onCheckedChange={() =>
              press({ label: title, action: row.toggle!.action, value: row.toggle!.value }, row)
            }
          />
        ) : null}
      </div>
    </div>
  );
}

function useFleetState() {
  const gt = useGT();
  return (state: string | undefined): readonly [string, HubTone] => {
    switch (state) {
      case "updated":
        return [gt`Updated`, "ok"];
      case "up_to_date":
        return [gt`Up to date`, "ok"];
      case "managed":
      case "managed_elsewhere":
        return [gt`Managed elsewhere`, "dim"];
      case "checking":
      case "downloading":
      case "installing":
      case "updating":
      case "restarting":
        return [gt`Updating`, "busy"];
      case "waiting_idle":
        return [gt`Waiting for idle`, "warn"];
      case "offline":
        return [gt`Offline`, "warn"];
      case "manual":
        return [gt`Manual`, "dim"];
      case "skipped":
      case "cancelled":
        return [gt`Skipped`, "dim"];
      case "failed":
        return [gt`Failed`, "bad"];
      default:
        return [gt`Pending`, "dim"];
    }
  };
}

function FleetRow({ row }: { readonly row: HubRow }) {
  const gt = useGT();
  const { page } = useRowActions();
  const stateOf = useFleetState();
  const machines = row.fleet?.machines ?? [];
  const item = (machine: string, entry: FleetItem, fallback: string) => {
    const [text, tone] = stateOf(entry.state);
    return (
      <div key={entry.id ?? fallback} className="flex min-h-7 flex-wrap items-center gap-2 text-xs">
        <span className="min-w-24 text-foreground">{entry.title ?? entry.name ?? fallback}</span>
        <span className="min-w-0 flex-1 text-muted-foreground">{entry.line ?? entry.note}</span>
        {entry.retryable ? (
          <ActionButton
            button={{
              label: gt`Retry`,
              action: "fleet-update-retry",
              value: entry.id ? `${machine}\u001f${entry.id}` : machine,
            }}
            row={row}
          />
        ) : null}
        <Badge variant={badgeVariant(tone)}>{text}</Badge>
      </div>
    );
  };
  return (
    <SettingsRow
      id={hubRowId(page, row.label ?? "")}
      title={row.label ?? ""}
      description={row.note}
      control={<RowControl row={row} />}
    >
      {machines.length > 0 ? (
        <div className="flex flex-col gap-3 pb-2">
          {machines.map((machine) => (
            <div key={machine.id} className="rounded-lg border border-border/60 px-3 py-2">
              <p className="text-sm font-medium">
                {machine.name || gt`Computer`}
                {machine.isLocal ? (
                  <span className="font-normal text-muted-foreground"> · {gt`This computer`}</span>
                ) : null}
                {machine.online === false ? (
                  <span className="font-normal text-warning-foreground"> · {gt`Offline`}</span>
                ) : null}
              </p>
              {machine.app ? item(machine.id, machine.app, "Backplane") : null}
              {(machine.providers ?? []).map((provider) =>
                item(machine.id, provider, provider.id ?? ""),
              )}
            </div>
          ))}
        </div>
      ) : null}
    </SettingsRow>
  );
}

export function HubRowView(props: {
  readonly row: HubRow;
  /** Drawn under the row, such as the sign-in its button started. */
  readonly children?: ReactNode;
}) {
  const { row } = props;
  const { press, page } = useRowActions();
  switch (row.kind) {
    case "card":
      return <CardRow row={row} />;
    case "fleet-update":
      return <FleetRow row={row} />;
    case "group":
      return (
        <div className="px-3 pt-4 pb-1.5 text-xs font-medium text-muted-foreground sm:px-4">
          {row.label}
          {row.note ? <span className="font-normal"> · {row.note}</span> : null}
        </div>
      );
    case "empty":
      return (
        <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
          <PuzzleIcon className="size-5 text-muted-foreground" />
          <p className="text-sm font-medium">{row.label}</p>
          {row.note ? <p className="max-w-md text-xs text-muted-foreground">{row.note}</p> : null}
          <div className="flex flex-wrap justify-center gap-2 empty:hidden">
            {(row.buttons ?? []).map((button) => (
              <ActionButton key={`${button.action}:${button.value}`} button={button} row={row} />
            ))}
          </div>
        </div>
      );
    case "code":
      return (
        <pre className="mx-3 my-2 max-h-80 overflow-auto rounded-lg border bg-background p-3 font-mono text-xs text-muted-foreground sm:mx-4">
          {row.text}
        </pre>
      );
    case "paste":
      return (
        <div className="flex flex-col gap-2 px-3 py-3 sm:px-4">
          {row.note ? <p className="text-xs text-muted-foreground">{row.note}</p> : null}
          {(row.fields ?? []).map((field) => (
            <PasteBox key={field.name} field={field} />
          ))}
        </div>
      );
    case "tool":
      return (
        <div className="flex items-center gap-3 py-2 ps-13 pe-3 sm:ps-14 sm:pe-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs">{row.label}</p>
            {row.note ? <p className="truncate text-xs text-muted-foreground">{row.note}</p> : null}
          </div>
          {row.toggle ? (
            <Switch
              size="sm"
              checked={row.toggle.on}
              aria-label={row.label ?? ""}
              onCheckedChange={() =>
                press({ label: "", action: row.toggle!.action, value: row.toggle!.value }, row)
              }
            />
          ) : null}
        </div>
      );
  }
  const qr = row.qr ?? [];
  const note = row.note ?? "";
  const details = <RowDetails row={row} />;
  return (
    <SettingsRow
      id={hubRowId(page, row.label ?? "")}
      className={cn((row.sub === true || row.in === true) && "ps-8 sm:ps-10")}
      title={
        row.step ? (
          <span className="flex items-center gap-2">
            <StepMark row={row} />
            {row.label}
          </span>
        ) : (
          (row.label ?? "")
        )
      }
      description={note ? <Note row={row} text={note} /> : undefined}
      status={details}
      resetAction={
        row.changed && row.reset ? (
          <SettingResetButton
            ariaLabel={`Reset ${row.label ?? ""}`}
            onClick={() => press({ label: "", ...row.reset! }, row)}
          />
        ) : undefined
      }
      control={<RowControl row={row} />}
    >
      {qr.length > 0 ? (
        <div className="flex flex-wrap items-center gap-4 pt-3 pb-3">
          <QrCode lines={qr} />
          {row.qrnote ? (
            <p className="max-w-64 text-xs text-muted-foreground">{row.qrnote}</p>
          ) : null}
        </div>
      ) : null}
      {props.children}
    </SettingsRow>
  );
}

function PasteBox({ field }: { readonly field: HubField }) {
  const { typed, type } = useRowActions();
  return (
    <Textarea
      aria-label={field.hint ?? field.name}
      placeholder={field.hint ?? ""}
      className="min-h-32 font-mono text-xs"
      value={typed[field.name] ?? field.value ?? ""}
      onChange={(event) => type(field.name, event.target.value)}
    />
  );
}

export function HubSectionView(props: {
  readonly section: HubSection;
  readonly hideTitle?: boolean;
}) {
  const { section } = props;
  const row: HubRow = { label: section.title };
  return (
    <SettingsSection
      title={section.title}
      hideTitle={props.hideTitle ?? false}
      description={section.description || undefined}
      headerAction={
        section.actions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {section.actions.map((button, index) => (
              <ActionButton
                key={`${button.action}:${button.value}`}
                button={button}
                row={row}
                prominent={index === 0}
              />
            ))}
          </div>
        ) : undefined
      }
    >
      {section.rows.map((entry, index) => (
        // Two rows may share a label, such as two machines of one name.
        // oxlint-disable-next-line react/no-array-index-key
        <HubRowView key={`${entry.label ?? ""}:${index}`} row={entry} />
      ))}
    </SettingsSection>
  );
}

export function AdvancedToggle(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  return (
    <Button
      variant="ghost-muted"
      size="sm"
      className="self-start"
      aria-expanded={props.open}
      onClick={() => props.onOpenChange(!props.open)}
    >
      <ChevronDownIcon className={cn("size-4 transition-transform", !props.open && "-rotate-90")} />
      {gt`Advanced`}
    </Button>
  );
}
