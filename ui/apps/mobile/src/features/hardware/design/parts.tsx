/** The page, states and rows every design panel shares. */
import { LegendList } from "@legendapp/list/react-native";
import type { Tone } from "@t3tools/backplane/hardware/model";
import type { HubConnection } from "@t3tools/backplane/hub";
import type { DesignPanelId, Drawing } from "@t3tools/backplane/views";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import type { ReactElement, ReactNode } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../../components/ui/AppActivityIndicator";
import type { AppBarProps } from "../../../components/ui/AppBar.types";
import { AppText as Text, AppTextInput } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { RowPressable } from "../../../components/ui/RowPressable";
import { ScreenContent } from "../../../components/ui/ScreenContent";
import {
  useSearchToolbarInset,
  useSheetContentBottomInset,
} from "../../../components/ui/useBarInset";
import { cn } from "../../../lib/cn";
import { NativeScrollView } from "../../../native/NativeScrollViewMarker";
import { HardwareBar, type HardwarePageProps } from "../HardwareBar";

/** What a panel can do outside itself. A project's own page has no agent and no files. */
export interface DesignActions {
  /** Opens a drawing with `refs` lit, looking at `box` when there is one. */
  readonly show: (
    view: Drawing,
    refs: ReadonlyArray<string>,
    box?: readonly [number, number, number, number] | null,
  ) => void;
  readonly openPanel: (panel: DesignPanelId) => void;
  readonly openFile: ((path: string) => void) | null;
  /** Sends a message to the thread's agent. */
  readonly tellAgent: ((text: string) => void) | null;
  /** Puts words into the composer for the person to finish. */
  readonly draft: ((text: string) => void) | null;
}

export interface DesignPanelProps<T> {
  readonly page: HardwarePageProps;
  readonly environmentId: EnvironmentId;
  readonly hub: HubConnection;
  readonly thread: string;
  readonly project: string;
  readonly value: T;
  readonly act: DesignActions;
}

export const TONE_TEXT: Record<Tone, string> = {
  ok: "text-emerald-500",
  warn: "text-warning-foreground",
  bad: "text-danger-foreground",
  quiet: "text-foreground-muted",
};

const TONE_DOT: Record<Tone, string> = {
  ok: "bg-emerald-500",
  warn: "bg-warning-foreground",
  bad: "bg-danger-foreground",
  quiet: "bg-foreground-muted",
};

export const ToneDot = ({ tone }: { readonly tone: Tone }) => (
  <View className={cn("size-2 shrink-0 rounded-full", TONE_DOT[tone])} />
);

type Bar = Pick<AppBarProps, "actions" | "menus" | "search" | "subtitle">;

/** A panel that is one list, under the bar of the hardware views. */
export function PanelList<Row>(props: {
  readonly page: HardwarePageProps;
  readonly bar?: Bar;
  readonly rows: ReadonlyArray<Row>;
  readonly keyOf: (row: Row) => string;
  readonly kindOf?: (row: Row) => string;
  readonly renderRow: (row: Row, index: number) => ReactElement;
  /** What the rows read besides themselves, such as which one is open. */
  readonly extra?: unknown;
  readonly header?: ReactElement | null;
  readonly footer?: ReactElement | null;
}) {
  const searchInset = useSearchToolbarInset(props.bar?.search);
  const bottomInset = useSheetContentBottomInset();
  const { kindOf } = props;
  return (
    <>
      <HardwareBar {...props.page} {...props.bar} />
      <ScreenContent surface="screen">
        <LegendList
          renderScrollComponent={NativeScrollView}
          className="flex-1 bg-sheet"
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustsScrollIndicatorInsets
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: bottomInset + searchInset + 16,
          }}
          data={props.rows}
          extraData={props.extra}
          keyExtractor={props.keyOf}
          {...(kindOf ? { getItemType: (row: Row) => kindOf(row) } : {})}
          ListHeaderComponent={
            props.header ? <View className="gap-4 pb-4">{props.header}</View> : null
          }
          ListFooterComponent={props.footer ?? null}
          renderItem={({ item, index }) => props.renderRow(item, index)}
        />
      </ScreenContent>
    </>
  );
}

/** In place of a panel that has nothing to list. */
export function PanelNote(props: {
  readonly page: HardwarePageProps;
  readonly title: string;
  readonly text?: string;
  readonly waiting?: boolean;
}) {
  return (
    <>
      <HardwareBar {...props.page} />
      <ScreenContent surface="screen">
        <View className="flex-1 items-center justify-center bg-sheet">
          {props.waiting ? (
            <PanelWaiting text={props.title} />
          ) : (
            <EmptyState variant="plain" title={props.title} detail={props.text ?? ""} />
          )}
        </View>
      </ScreenContent>
    </>
  );
}

export const PanelWaiting = ({ text }: { readonly text: string }) => (
  <View accessibilityRole="progressbar" className="items-center gap-3 py-10">
    <AppActivityIndicator />
    <Text textRole="footnote" className="text-foreground-muted">
      {text}
    </Text>
  </View>
);

/** A row of a card that spans several list items: the first and last round its corners. */
export function CardRow(props: {
  readonly first: boolean;
  readonly last: boolean;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={cn(
        "overflow-hidden border-continuous bg-grouped-card",
        props.first ? "rounded-t-[22px]" : "border-t border-border-subtle",
        props.last && "rounded-b-[22px]",
      )}
    >
      {props.children}
    </View>
  );
}

/** A row that opens what is under it. */
export function OpenRow(props: {
  readonly label: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly quiet?: boolean;
  readonly summary: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <>
      <RowPressable
        accessibilityRole="button"
        accessibilityLabel={props.label}
        accessibilityState={{ expanded: props.open }}
        onPress={props.onToggle}
        className="active:bg-subtle"
      >
        <View
          className={cn(
            "min-h-14 flex-row items-center gap-3 px-4 py-3",
            props.quiet && "opacity-60",
          )}
        >
          {props.summary}
        </View>
      </RowPressable>
      {props.open ? <View className="gap-3 px-4 pb-4">{props.children}</View> : null}
    </>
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
    <View className="flex-row flex-wrap gap-x-6 gap-y-3 px-2">
      {props.items.map((item) => (
        <View key={item.label} accessible accessibilityLabel={`${item.label}: ${item.value}`}>
          <Text
            textRole="headline"
            className={cn("font-t3-medium tabular-nums", item.tone && TONE_TEXT[item.tone])}
          >
            {item.value}
          </Text>
          <Text textRole="footnote" className="text-foreground-muted">
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** What came of a press, under what was pressed. */
export function PressNote(props: { readonly text: string | null; readonly failed?: boolean }) {
  if (!props.text) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      textRole="footnote"
      className={props.failed ? TONE_TEXT.bad : TONE_TEXT.quiet}
    >
      {props.text}
    </Text>
  );
}

export function Fact(props: { readonly name: string; readonly value: string }) {
  if (!props.value) return null;
  return (
    <View className="flex-row gap-3">
      <Text textRole="footnote" className="w-28 shrink-0 text-foreground-muted">
        {props.name}
      </Text>
      <Text textRole="footnote" selectable className="min-w-0 flex-1">
        {props.value}
      </Text>
    </View>
  );
}

/** A value that is saved when the person says so. */
export function FieldEditor(props: {
  readonly label: string;
  readonly value: string;
  readonly saved: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
  readonly onSave: () => void;
  readonly keyboardType?: "decimal-pad";
  /** Whether what is written can be saved. */
  readonly valid?: boolean;
}) {
  const gt = useGT();
  const changed = props.valid !== false && props.value.trim() !== props.saved;
  return (
    <View className="gap-1.5">
      <Text textRole="footnote" className="text-foreground-muted">
        {props.label}
      </Text>
      <View className="flex-row items-center gap-2">
        <AppTextInput
          className="min-w-0 flex-1 font-mono"
          accessibilityLabel={props.label}
          value={props.value}
          editable={!props.disabled}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          {...(props.keyboardType ? { keyboardType: props.keyboardType } : {})}
          onChangeText={props.onChange}
          onSubmitEditing={() => {
            if (changed) props.onSave();
          }}
        />
        {changed ? (
          <Button
            size="compact"
            tone="primary"
            label={gt`Save`}
            disabled={props.disabled}
            onPress={props.onSave}
          />
        ) : null}
      </View>
    </View>
  );
}
