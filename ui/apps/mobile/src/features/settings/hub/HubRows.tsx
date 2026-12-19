/** Draws the hub's settings rows with the app's own list components. */
import { pressKey } from "@t3tools/backplane/settingsPage";
import {
  cardButtons,
  choiceLabel,
  controlsOf,
  type FleetItem,
  type HubButton,
  type HubField,
  type HubRow,
  type HubSection,
  type HubTone,
} from "@t3tools/backplane/settingsRows";
import { useGT } from "gt-react-native";
import { createContext, use, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { ListRowLayout } from "../../../components/ui/ListRowLayout";
import { ListToggleRow } from "../../../components/ui/ListToggleRow";
import { Menu } from "../../../components/ui/Menu";
import { RowPressable } from "../../../components/ui/RowPressable";
import { SecretTextInput } from "../../../components/ui/SecretTextInput";
import { SegmentedControl } from "../../../components/ui/SegmentedControl";
import { ThemedSwitch } from "../../../components/ui/ThemedSwitch";
import { cn } from "../../../lib/cn";
import { tryCopyTextWithHaptic } from "../../../lib/copyTextWithHaptic";
import { SettingsSection } from "../components/SettingsSection";

export interface HubRowActions {
  readonly pending: string | null;
  readonly typed: Readonly<Record<string, string>>;
  readonly type: (name: string, text: string) => void;
  readonly press: (button: HubButton, row: HubRow) => void;
  /** Opens the picker of a long list, such as a time zone. */
  readonly pick: (row: HubRow) => void;
}

const RowActions = createContext<HubRowActions | null>(null);
export const HubRowActionsProvider = RowActions.Provider;

function useRowActions(): HubRowActions {
  const actions = use(RowActions);
  if (!actions) throw new Error("A hub row is drawn outside its page.");
  return actions;
}

const TONE_TEXT: Readonly<Record<string, string>> = {
  ok: "text-emerald-500",
  warn: "text-warning-foreground",
  bad: "text-danger-foreground",
};

const DANGEROUS = /^(remove|delete|revoke|sign out|forget|unlink|disconnect|drop)\b/i;

function Badge(props: { readonly tone: HubTone | undefined; readonly text: string }) {
  return (
    <View className="self-start rounded-full bg-subtle px-2.5 py-1">
      <Text
        textRole="footnote"
        className={cn("font-t3-medium", TONE_TEXT[props.tone ?? ""] ?? "text-foreground-muted")}
      >
        {props.text}
      </Text>
    </View>
  );
}

function ActionButton({ button, row }: { readonly button: HubButton; readonly row: HubRow }) {
  const { pending, press } = useRowActions();
  return (
    <Button
      size="compact"
      label={button.label}
      tone={
        DANGEROUS.test(button.label)
          ? "danger"
          : button.on === true && button.action !== "setting"
            ? "primary"
            : "secondary"
      }
      loading={pending === pressKey(button)}
      disabled={pending !== null || button.disabled === true}
      onPress={() => press(button, row)}
    />
  );
}

function FieldInput({ field, row }: { readonly field: HubField; readonly row: HubRow }) {
  const { typed, type, press, pending } = useRowActions();
  const submit = row.buttons?.[0];
  const shared = {
    accessibilityLabel: [row.label, field.hint].filter(Boolean).join(": "),
    placeholder: field.hint ?? "",
    value: typed[field.name] ?? field.value ?? "",
    editable: pending === null,
    onChangeText: (text: string) => type(field.name, text),
    onSubmitEditing: () => {
      if (submit) press(submit, row);
    },
  };
  return (
    <View className={field.w ? "min-w-24" : "w-full"}>
      {field.secret ? (
        <SecretTextInput {...shared} />
      ) : (
        <AppTextInput {...shared} autoCapitalize="none" autoCorrect={false} returnKeyType="done" />
      )}
    </View>
  );
}

function CopyButton({ text }: { readonly text: string }) {
  const gt = useGT();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="compact"
      tone="text"
      icon={copied ? "checkmark" : "doc.on.doc"}
      label={copied ? gt`Copied` : gt`Copy`}
      onPress={() => {
        void tryCopyTextWithHaptic(text).then((done) => {
          if (!done) return;
          setCopied(true);
          setTimeout(() => setCopied(false), 1_500);
        });
      }}
    />
  );
}

function QrCode({ lines }: { readonly lines: ReadonlyArray<string> }) {
  const gt = useGT();
  // Dark on white with the four empty modules around it that scanners need, in either theme.
  const size = lines.length + 8;
  const path = lines
    .flatMap((line, y) =>
      line.split("").map((cell, x) => (cell === "1" ? `M${x + 4} ${y + 4}h1v1h-1z` : "")),
    )
    .join("");
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={gt`QR code`}
      className="size-52 overflow-hidden rounded-2xl"
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${size} ${size}`}>
        <Rect width={size} height={size} fill="#fff" />
        <Path d={path} fill="#000" />
      </Svg>
    </View>
  );
}

/** Where a sign-in, an install or a machine stands. A phase this does not know has no badge. */
function usePhase(row: HubRow): { readonly text: string; readonly tone: HubTone } | null {
  const gt = useGT();
  const phases: Readonly<Record<string, readonly [string, HubTone]>> = row.vmId
    ? {
        available: [gt`Available`, "dim"],
        connecting: [gt({ context: "connection status" })`Connecting`, "warn"],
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

function RowDetails({ row }: { readonly row: HubRow }) {
  const gt = useGT();
  const { press } = useRowActions();
  const phase = usePhase(row);
  const cost = row.costCard;
  const link = row.sublink;
  const costValue = (key: string) => cost?.args?.find((arg) => arg.k === key)?.v;
  const money = (cents: number) =>
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: cost?.currency || "USD",
      maximumFractionDigits: cents < 100 ? 3 : 2,
    }).format(cents / 100);
  const moves = [
    [gt`Moves`, row.readiness?.moves],
    [gt`Stays`, row.readiness?.stays],
  ] as const;
  return (
    <>
      {phase ? <Badge tone={phase.tone} text={phase.text} /> : null}
      {row.deviceCode && row.phase === "device-code" ? (
        <View className="flex-row items-center gap-1">
          <Text selectable className="font-mono text-2xl text-foreground">
            {row.deviceCode}
          </Text>
          <CopyButton text={row.deviceCode} />
        </View>
      ) : null}
      {(row.readiness?.checks ?? []).map((check) => (
        <View key={check.label} className="gap-2">
          <View className="flex-row items-center gap-2">
            <SymbolView
              name={check.done === true ? "checkmark.circle.fill" : "circle"}
              size={16}
              type="monochrome"
              tintColorClassName={check.done === true ? "accent-emerald-500" : "accent-icon-muted"}
            />
            <Text textRole="footnote" className="min-w-0 flex-1 text-foreground">
              {check.label}
            </Text>
          </View>
          <Buttons buttons={check.buttons ?? []} row={row} />
        </View>
      ))}
      {moves.map(([title, items]) =>
        items?.length ? (
          <Text key={title} textRole="footnote" className="text-foreground-muted">
            {`${title}: ${items.join(" · ")}`}
          </Text>
        ) : null,
      )}
      {cost ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {[
            cost.plan_name,
            costValue("cpu") ? gt`${{ cpu: costValue("cpu")! }} CPU` : "",
            costValue("memory") ? gt`${{ memory: costValue("memory")! }} GB` : "",
            cost.hourly_cents === undefined
              ? ""
              : gt`${{ price: money(cost.hourly_cents) }} an hour`,
            cost.monthly_estimate_cents === undefined
              ? ""
              : gt`about ${{ price: money(cost.monthly_estimate_cents) }} a month`,
          ]
            .filter(Boolean)
            .join(" · ")}
          {"\n"}
          {gt`Billed by your hosting provider, not Backplane.`}
        </Text>
      ) : null}
      {row.progress === undefined ? null : (
        <View className="h-1 overflow-hidden rounded-full bg-subtle-strong">
          <View
            className="h-full bg-primary"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, row.progress)) * 100)}%` }}
          />
        </View>
      )}
      {link ? (
        <Button size="compact" tone="text" label={link.label} onPress={() => press(link, row)} />
      ) : null}
    </>
  );
}

function Buttons(props: { readonly buttons: ReadonlyArray<HubButton>; readonly row: HubRow }) {
  if (props.buttons.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-2">
      {props.buttons.map((button) => (
        <ActionButton
          key={`${button.action}:${button.value}:${button.label}`}
          button={button}
          row={props.row}
        />
      ))}
    </View>
  );
}

function MenuValue({ text }: { readonly text: string }) {
  return (
    <View className="max-w-[45%] shrink flex-row items-center gap-1.5">
      <Text className="shrink text-right text-foreground-muted" numberOfLines={1}>
        {text}
      </Text>
      <SymbolView
        name="chevron.up.chevron.down"
        size={13}
        type="monochrome"
        tintColorClassName="accent-icon-muted"
      />
    </View>
  );
}

function ChoiceRow(props: {
  readonly row: HubRow;
  readonly current: HubButton;
  readonly choices: ReadonlyArray<HubButton>;
}) {
  const { press, pending } = useRowActions();
  const { row, current, choices } = props;
  const pick = (value: string) => {
    const button = choices.find((choice) => choice.value === value);
    if (button && button !== current) press(button, row);
  };
  const content = { label: row.label ?? "", description: row.note };
  if (choices.length <= 3 && choices.every((choice) => choice.label.length <= 12)) {
    return (
      <View className="gap-1 pb-3">
        <ListRowLayout {...content} />
        <View className="px-4">
          <SegmentedControl
            selected={current.value}
            options={choices.map((choice) => ({
              value: choice.value,
              label: choiceLabel(choice),
              accessibilityLabel: [row.label, choiceLabel(choice)].filter(Boolean).join(", "),
            }))}
            onSelect={(value) => {
              if (pending === null) pick(value);
            }}
          />
        </View>
      </View>
    );
  }
  return (
    <Menu
      accessibilityRole="button"
      accessibilityLabel={[row.label, choiceLabel(current)].filter(Boolean).join(", ")}
      actions={choices.map((choice) => ({
        id: choice.value,
        title: choiceLabel(choice),
        state: choice === current ? "on" : "off",
        attributes: { disabled: pending !== null || choice.disabled === true },
      }))}
      onPressAction={({ nativeEvent }) => pick(nativeEvent.event)}
    >
      <View>
        <ListRowLayout {...content} accessory={<MenuValue text={choiceLabel(current)} />} />
      </View>
    </Menu>
  );
}

function SelectRow({ row }: { readonly row: HubRow }) {
  const { pick } = useRowActions();
  const select = row.select!;
  const current =
    select.currentLabel ||
    select.options.find((option) => option.value === select.current)?.label ||
    select.current;
  return (
    <RowPressable
      accessibilityRole="button"
      accessibilityLabel={[row.label, current].filter(Boolean).join(", ")}
      onPress={() => pick(row)}
      className="bg-grouped-card"
    >
      <ListRowLayout
        label={row.label ?? ""}
        description={row.note}
        detail={current}
        accessory={
          <SymbolView
            name="chevron.right"
            size={16}
            tintColorClassName="accent-chevron"
            type="monochrome"
            weight="semibold"
          />
        }
      />
    </RowPressable>
  );
}

/** A card with a tile, such as a skill or a tool server. It opens in place when it has details. */
function CardRow({ row }: { readonly row: HubRow }) {
  const { press, pending } = useRowActions();
  const buttons = cardButtons(row);
  const icon = typeof row.icon === "object" ? row.icon : undefined;
  const title = row.title || row.label || "";
  const pill = row.pill && !/^(on|off)$/i.test(row.pill.text) ? row.pill : undefined;
  const heading = (
    <ListRowLayout
      label={title}
      description={
        [typeof row.sub === "string" ? row.sub : "", row.meta].filter(Boolean).join("\n") ||
        undefined
      }
      leading={
        icon ? (
          <View
            className="size-7 items-center justify-center rounded-lg"
            style={{ backgroundColor: icon.bg }}
          >
            <Text className="text-xs font-t3-bold" style={{ color: "#fff" }}>
              {icon.text}
            </Text>
          </View>
        ) : undefined
      }
      accessory={
        <View className="flex-row items-center gap-2">
          {row.badge ? <Badge tone="" text={row.badge} /> : null}
          {pill ? <Badge tone={pill.tone} text={pill.text} /> : null}
          {row.toggle ? (
            <ThemedSwitch
              value={row.toggle.on}
              disabled={pending !== null}
              accessibilityLabel={title}
              onValueChange={() => press({ label: title, ...row.toggle! }, row)}
            />
          ) : null}
        </View>
      }
    />
  );
  return (
    <View className={row.open ? "bg-subtle" : undefined}>
      {row.press ? (
        <RowPressable
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded: row.open === true }}
          onPress={() => press({ label: title, ...row.press! }, row)}
        >
          {heading}
        </RowPressable>
      ) : (
        heading
      )}
      {row.fields?.length || buttons.length > 0 ? (
        <View className="gap-3 px-4 pb-4">
          {(row.fields ?? []).map((field) => (
            <FieldInput key={field.name} field={field} row={row} />
          ))}
          <Buttons buttons={buttons} row={row} />
        </View>
      ) : null}
    </View>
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

function FleetMachines({ row }: { readonly row: HubRow }) {
  const gt = useGT();
  const stateOf = useFleetState();
  const item = (machine: string, entry: FleetItem, fallback: string) => {
    const [text, tone] = stateOf(entry.state);
    const line = entry.line ?? entry.note;
    return (
      <View key={entry.id ?? fallback} className="gap-1.5">
        <View className="flex-row items-center gap-2">
          <Text className="min-w-0 flex-1 text-foreground">
            {entry.title ?? entry.name ?? fallback}
          </Text>
          <Badge tone={tone} text={text} />
        </View>
        {line ? (
          <Text textRole="footnote" className="text-foreground-muted">
            {line}
          </Text>
        ) : null}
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
      </View>
    );
  };
  return (row.fleet?.machines ?? []).map((machine) => (
    <View key={machine.id} className="gap-2 rounded-2xl border border-border-subtle p-3">
      <Text className="font-t3-medium text-foreground">
        {[
          machine.name || gt`Computer`,
          machine.isLocal ? gt`This hub` : "",
          machine.online === false ? gt`Offline` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {machine.app ? item(machine.id, machine.app, "Backplane") : null}
      {(machine.providers ?? []).map((provider) => item(machine.id, provider, provider.id ?? ""))}
    </View>
  ));
}

/** A row with something under its words: boxes, buttons, a code, an install under way. */
function PlainRow({ row, below }: { readonly row: HubRow; readonly below?: boolean }) {
  const gt = useGT();
  const { press } = useRowActions();
  const buttons = controlsOf(row.buttons ?? []);
  const tone = TONE_TEXT[row.tone ?? ""] ?? "text-foreground-muted";
  return (
    <View
      className={cn(
        "gap-3 px-4",
        below ? "pb-2.5" : "py-3.5",
        (row.sub === true || row.in === true) && "pl-8",
      )}
    >
      <View className="flex-row items-start gap-3">
        {row.step ? (
          <SymbolView
            name={row.step === "done" ? "checkmark.circle.fill" : "circle"}
            size={18}
            type="monochrome"
            tintColorClassName={
              row.step === "done"
                ? "accent-emerald-500"
                : row.phase === "failed"
                  ? "accent-danger-foreground"
                  : "accent-icon-muted"
            }
          />
        ) : null}
        <View className="min-w-0 flex-1 gap-1">
          {row.label ? <Text className="text-foreground">{row.label}</Text> : null}
          {row.note ? (
            <Text selectable textRole="footnote" className={tone}>
              {row.note}
            </Text>
          ) : null}
        </View>
        {row.changed && row.reset ? (
          <Button
            size="compact"
            tone="text"
            label={gt`Reset`}
            onPress={() => press({ label: "", ...row.reset! }, row)}
          />
        ) : null}
      </View>
      {row.copy ? <CopyButton text={row.copy} /> : null}
      <RowDetails row={row} />
      {row.fields?.length ? (
        <View className="flex-row flex-wrap gap-2">
          {row.fields.map((field) => (
            <FieldInput key={field.name} field={field} row={row} />
          ))}
        </View>
      ) : null}
      <Buttons buttons={buttons.extra} row={row} />
      {row.qr?.length ? (
        <View className="items-center gap-3 py-1">
          <QrCode lines={row.qr} />
          {row.qrnote ? (
            <Text textRole="footnote" className="text-center text-foreground-muted">
              {row.qrnote}
            </Text>
          ) : null}
        </View>
      ) : null}
      {row.kind === "fleet-update" ? <FleetMachines row={row} /> : null}
    </View>
  );
}

const hasDetails = (row: HubRow) =>
  Boolean(row.fields?.length) ||
  Boolean(row.qr?.length) ||
  Boolean(row.copy) ||
  Boolean(row.phase) ||
  Boolean(row.step) ||
  Boolean(row.sublink) ||
  Boolean(row.readiness) ||
  Boolean(row.costCard) ||
  row.progress !== undefined ||
  (row.changed === true && row.reset !== undefined);

function HubRowView({ row }: { readonly row: HubRow }) {
  const { press, pending, typed, type } = useRowActions();
  switch (row.kind) {
    case "card":
      return <CardRow row={row} />;
    case "group":
      return (
        <Text textRole="footnote" className="px-4 pt-4 pb-1.5 font-t3-medium text-foreground-muted">
          {[row.label, row.note].filter(Boolean).join(" · ")}
        </Text>
      );
    case "code":
      return (
        <ScrollView horizontal className="m-4 max-h-80 rounded-2xl bg-subtle">
          <Text selectable className="p-3 font-mono text-xs text-foreground-muted">
            {row.text}
          </Text>
        </ScrollView>
      );
    case "paste":
      return (
        <View className="gap-2 p-4">
          {row.note ? (
            <Text textRole="footnote" className="text-foreground-muted">
              {row.note}
            </Text>
          ) : null}
          {(row.fields ?? []).map((field) => (
            <AppTextInput
              key={field.name}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={field.hint ?? field.name}
              placeholder={field.hint ?? ""}
              className="min-h-32 font-mono text-xs"
              value={typed[field.name] ?? field.value ?? ""}
              onChangeText={(text) => type(field.name, text)}
            />
          ))}
        </View>
      );
    case "tool":
      return row.toggle ? (
        <ListToggleRow
          label={row.label ?? ""}
          description={row.note}
          value={row.toggle.on}
          onValueChange={() => press({ label: "", ...row.toggle! }, row)}
        />
      ) : (
        <ListRowLayout label={row.label ?? ""} description={row.note} />
      );
  }
  if (row.select) return <SelectRow row={row} />;
  if (!hasDetails(row)) {
    const controls = controlsOf(row.buttons ?? []);
    if (controls.kind === "switch" && controls.extra.length === 0) {
      return (
        <ListToggleRow
          label={row.label ?? ""}
          description={row.note}
          disabled={pending !== null}
          value={controls.on}
          onValueChange={() => press(controls.press, row)}
        />
      );
    }
    if (controls.kind === "choice" && controls.extra.length === 0) {
      return <ChoiceRow row={row} current={controls.current} choices={controls.choices} />;
    }
  }
  const controls = controlsOf(row.buttons ?? []);
  return (
    <>
      {controls.kind === "switch" ? (
        <ListToggleRow
          label={row.label ?? ""}
          description={row.note}
          disabled={pending !== null}
          value={controls.on}
          onValueChange={() => press(controls.press, row)}
        />
      ) : controls.kind === "choice" ? (
        <ChoiceRow row={row} current={controls.current} choices={controls.choices} />
      ) : null}
      <PlainRow
        below={controls.kind !== "buttons"}
        row={controls.kind === "buttons" ? row : { ...row, label: "", note: "", tone: "" }}
      />
    </>
  );
}

export function HubSectionView(props: {
  readonly section: HubSection;
  readonly hideTitle?: boolean;
  readonly children?: ReactNode;
}) {
  const { section } = props;
  const row: HubRow = { label: section.title };
  return (
    <View className="gap-2">
      <SettingsSection
        title={props.hideTitle ? undefined : section.title}
        footer={section.description || undefined}
      >
        {section.rows.map((entry, index) => (
          // Two rows may share a label, such as two machines of one name.
          // oxlint-disable-next-line react/no-array-index-key
          <View
            key={`${entry.label ?? ""}:${index}`}
            className={
              index > 0 && entry.sub !== true ? "border-t border-border-subtle" : undefined
            }
          >
            <HubRowView row={entry} />
          </View>
        ))}
      </SettingsSection>
      <Buttons buttons={section.actions} row={row} />
    </View>
  );
}
