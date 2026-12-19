/** What a thread has beside its messages: its order, usage, background work and family. */
import { StackActions, type StaticScreenProps, useNavigation } from "@react-navigation/native";
import {
  type BuyOffer,
  contextLine,
  isWorking,
  type PauseButton,
  pressPause,
  relatedThreads,
  startOrder,
  type ThreadOrder,
  type ThreadUsage,
  type ThreadWork,
  workNote,
} from "@t3tools/backplane/threadPanels";
import { type EnvironmentId, type OrchestrationV2ThreadShell, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { ListActionRow } from "../../../components/ui/ListActionRow";
import { ListRow } from "../../../components/ui/ListRow";
import { ListSection } from "../../../components/ui/ListSection";
import { SheetHeader } from "../../../components/ui/SheetHeader";
import { cn } from "../../../lib/cn";
import { tryOpenWebLink } from "../../../lib/openExternalUrl";
import { useThreadShells } from "../../../state/entities";
import { showRefusal } from "./refused";
import { SheetBody } from "./SheetBody";
import { useThreadPanel } from "./useThreadPanel";

type Place = {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
};

export function ThreadDetailsSheet({ route }: StaticScreenProps<Place>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, threadId } = route.params;
  const place = { environmentId, threadId };
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader title={gt`Thread details`} onClose={() => navigation.goBack()} />
      <SheetBody>
        <OrderSection {...place} />
        <UsageSection {...place} />
        <WorkSection {...place} />
        <RelatedSection {...place} />
        <ListSection>
          <ListRow
            icon="doc.text.magnifyingglass"
            label={gt`Context & prompt`}
            onPress={() => navigation.navigate("ThreadContext", place)}
          />
          <BuyRow {...place} />
        </ListSection>
      </SheetBody>
    </View>
  );
}

/** Opens a thread in place of this sheet. */
function useOpenThread(environmentId: EnvironmentId) {
  const navigation = useNavigation();
  return (threadId: ThreadId) =>
    navigation.dispatch(StackActions.replace("Thread", { environmentId, threadId }));
}

const barColor = (tone: string) =>
  tone === "bad" ? "bg-danger-foreground" : tone ? "bg-warning-foreground" : "bg-primary";

function Meter(props: {
  readonly label: string;
  readonly value: string;
  /** Null draws no bar. */
  readonly percent: number | null;
  readonly tone: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${props.label}, ${props.value}`}
      className="gap-2 px-4 py-3"
    >
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
        <Text className="text-base text-foreground">{props.label}</Text>
        <Text className="shrink text-sm tabular-nums text-foreground-muted">{props.value}</Text>
      </View>
      {props.percent === null ? null : (
        <View className="h-1 overflow-hidden rounded-full bg-subtle-strong">
          <View
            className={cn("h-full rounded-full", barColor(props.tone))}
            style={{ width: `${Math.min(100, Math.max(0, props.percent))}%` }}
          />
        </View>
      )}
    </View>
  );
}

function UsageSection({ environmentId, threadId }: Place) {
  const gt = useGT();
  const { hub, value, refresh } = useThreadPanel<ThreadUsage>(
    "thread.usage",
    environmentId,
    threadId,
  );
  const context = value?.usage?.ctx;
  const budget = value?.usage?.budget;
  const windows = (value?.combo?.windows ?? []).filter((window) => window.applies);
  if (!context && !budget && windows.length === 0) return null;
  const press = (button: PauseButton) =>
    hub &&
    void pressPause(hub, threadId, "budget", button).then(
      refresh,
      showRefusal(gt`The limit did not change`),
    );
  return (
    <ListSection title={gt`Usage`}>
      {context ? (
        <Meter
          label={gt`Context`}
          value={contextLine(context)}
          percent={context.pct}
          tone={context.tone}
        />
      ) : null}
      {budget ? (
        <View>
          <Meter
            label={gt`Task budget`}
            value={gt`${{ spent: budget.spent }} of ${{ limit: budget.limit }}`}
            percent={Math.round(budget.frac * 100)}
            tone={budget.reached ? "bad" : ""}
          />
          <View className="flex-row flex-wrap gap-2 px-4 pb-3">
            {budget.buttons.map((button) => (
              <Chip key={button.action} label={button.label} onPress={() => press(button)} />
            ))}
          </View>
        </View>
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
    </ListSection>
  );
}

function WorkSection({ environmentId, threadId }: Place) {
  const gt = useGT();
  const navigation = useNavigation();
  const { hub, value, refresh } = useThreadPanel<ThreadWork>(
    "thread.work",
    environmentId,
    threadId,
  );
  const rows = value?.subs?.rows ?? [];
  if (rows.length === 0) return null;
  return (
    <ListSection title={gt`Background work`}>
      {rows.map((row, index) => {
        const content = {
          leading: (
            <View
              className={cn(
                "size-2 rounded-full",
                isWorking(row)
                  ? "bg-primary"
                  : row.state === "failed"
                    ? "bg-danger-foreground"
                    : "bg-foreground-muted/40",
              )}
            />
          ),
          label: row.title,
          description: workNote(row),
        };
        const { key } = row;
        return (
          <View key={key || `${row.title}:${index}`}>
            {key && row.detail ? (
              <ListRow
                {...content}
                onPress={() =>
                  navigation.navigate("ThreadSubagent", { environmentId, threadId, subagent: key })
                }
              />
            ) : (
              <View accessible className="min-h-14 flex-row items-center gap-3 px-4 py-3">
                <View className="size-6 items-center justify-center">{content.leading}</View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-base text-foreground">{content.label}</Text>
                  <Text className="text-sm text-foreground-muted">{content.description}</Text>
                </View>
              </View>
            )}
            {row.act && row.label ? (
              <View className="flex-row px-4 pb-3 pl-13">
                <Chip
                  label={row.label}
                  onPress={() =>
                    void hub
                      ?.call("work.act", { thread: threadId, act: row.act, value: row.value ?? "" })
                      .then(refresh, showRefusal(gt`Could not stop this`))
                  }
                />
              </View>
            ) : null}
          </View>
        );
      })}
    </ListSection>
  );
}

function RelatedSection({ environmentId, threadId }: Place) {
  const gt = useGT();
  const open = useOpenThread(environmentId);
  const { parent, children } = relatedThreads(
    threadId,
    useThreadShells()
      .filter((thread) => thread.environmentId === environmentId)
      .map(({ source }) => source),
  );
  if (!parent && children.length === 0) return null;
  const row = (thread: OrchestrationV2ThreadShell, isParent: boolean) => (
    <ListRow
      key={thread.id}
      icon={
        isParent
          ? "arrow.turn.left.up"
          : thread.lineage.relationshipToParent === "fork"
            ? "arrow.triangle.branch"
            : "robot"
      }
      label={thread.title}
      {...(thread.status === "running" ? { detail: gt`Working` } : {})}
      onPress={() => open(thread.id)}
    />
  );
  return (
    <ListSection title={gt`Related threads`}>
      {parent ? row(parent, true) : null}
      {children.map((thread) => row(thread, false))}
    </ListSection>
  );
}

/** The hub's offer to order the boards. A device that may not order is offered nothing. */
function BuyRow({ environmentId, threadId }: Place) {
  const gt = useGT();
  const open = useOpenThread(environmentId);
  const { hub, value } = useThreadPanel<BuyOffer>("thread.buy", environmentId, threadId);
  const [busy, setBusy] = useState(false);
  if (!hub || !value?.buy) return null;
  const buy = () => {
    setBusy(true);
    void startOrder(hub, threadId)
      .then((thread) => open(ThreadId.make(thread)), showRefusal(gt`Could not start the order`))
      .finally(() => setBusy(false));
  };
  return (
    <ListActionRow
      icon="cart"
      label={value.buy.label}
      description={value.buy.tip}
      loading={busy}
      onPress={buy}
    />
  );
}

function OrderSection({ environmentId, threadId }: Place) {
  const gt = useGT();
  const order = useThreadPanel<ThreadOrder>("thread.order", environmentId, threadId).value?.order;
  if (!order) return null;
  const notes = [order.line, order.waiting, order.customs].filter(Boolean);
  const pay = order.pay && /^https?:\/\//u.test(order.pay) ? order.pay : null;
  return (
    <ListSection title={order.name}>
      <View className="gap-3 p-4">
        {order.steps.map((step) => (
          <View
            key={step.label}
            accessible
            accessibilityLabel={
              step.mark === "done" ? gt`${{ step: step.label }}, done` : step.label
            }
            className="flex-row items-center gap-3"
          >
            <View className="size-4 items-center justify-center">
              {step.mark === "done" ? (
                <SymbolView name="checkmark" size={14} tintColorClassName="accent-primary-text" />
              ) : (
                <View
                  className={cn(
                    "size-2 rounded-full",
                    step.mark === "on" ? "bg-primary" : "bg-foreground-muted/40",
                  )}
                />
              )}
            </View>
            <Text
              className={cn(
                "min-w-0 flex-1 text-base",
                step.mark === "on" ? "font-t3-medium text-foreground" : "text-foreground-muted",
              )}
            >
              {step.label}
            </Text>
          </View>
        ))}
        {notes.map((note) => (
          <Text key={note} className="text-sm text-foreground-muted">
            {note}
          </Text>
        ))}
        {order.total || pay ? (
          <View className="flex-row items-center justify-between gap-3">
            <Text className="font-t3-medium text-base tabular-nums text-foreground">
              {order.total}
            </Text>
            {pay ? (
              <Button
                label={order.label ?? gt`Pay`}
                size="compact"
                tone="primary"
                onPress={() => void tryOpenWebLink(pay, "external-link")}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </ListSection>
  );
}
