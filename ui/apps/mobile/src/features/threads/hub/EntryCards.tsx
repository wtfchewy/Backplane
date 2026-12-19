/** The messages the hub has more to show of than their text: news, handed over work, a terminal. */
import { useNavigation } from "@react-navigation/native";
import { newsLinks } from "@t3tools/backplane/entries";
import type { HubEntry, HubHandoff, HubNews } from "@t3tools/backplane/hub";
import { adoptTerminal, commandEnd } from "@t3tools/backplane/terminals";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView, type AppSymbolName } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import { Chip } from "../../../components/ui/Chip";
import { cn } from "../../../lib/cn";
import { tryOpenWebLink } from "../../../lib/openExternalUrl";
import { useHub } from "../../settings/hub/useHub";
import { HubMarkdown } from "./HubMarkdown";
import { showRefusal } from "./refused";
import { useHubEntry } from "./useHubEntry";
import { useOpenHubLink } from "./useOpenHubLink";
import { useThreadPanel } from "./useThreadPanel";

interface Place {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}

const hasCard = (entry: HubEntry | undefined) =>
  Boolean(entry?.push || entry?.handoff || entry?.term);

/** The card of a message, or `children` when it is only text. */
export function EntryCard(
  props: Place & { readonly message: string; readonly children: ReactNode },
) {
  const { environmentId, thread, message } = props;
  const entry = useHubEntry(environmentId, thread, message);
  if (!entry || !hasCard(entry)) return props.children;
  const place = { environmentId, thread };
  return (
    <View className="mb-3">
      {entry.push ? (
        <NewsCard id={message} news={entry.push} {...place} />
      ) : entry.handoff ? (
        <HandoffCard handoff={entry.handoff} {...place} />
      ) : entry.term ? (
        <TerminalCard id={message} terminal={entry.term} {...place} />
      ) : null}
    </View>
  );
}

const CARD = "rounded-[20px] border border-border bg-card-alt";

const TONE = {
  warn: "text-warning-foreground",
  bad: "text-danger-foreground",
} as const;

function NewsCard(props: Place & { readonly id: string; readonly news: HubNews }) {
  const gt = useGT();
  const hub = useHub(props.environmentId);
  const { id, news } = props;
  const [opened, setOpened] = useState(false);
  const acked = news.acked === true;
  const first = news.items[0];
  if (!first) return null;
  const mark = () => {
    setOpened(false);
    void hub?.call("push.ack", { id, acked: !acked }).catch(showRefusal(gt`Could not mark this`));
  };
  if (acked && !opened) {
    return (
      <Pressable
        accessibilityRole="button"
        className="min-h-11 flex-row items-center gap-2 px-1 active:opacity-60"
        onPress={() => setOpened(true)}
      >
        <SymbolView name="checkmark" size={13} tintColorClassName="accent-icon-subtle" />
        <Text numberOfLines={1} className="min-w-0 shrink text-sm text-foreground-muted">
          {first.title}
        </Text>
        {news.items.length > 1 ? (
          <Text className="shrink-0 text-sm tabular-nums text-foreground-muted">
            {gt`and ${{ count: news.items.length - 1 }} more`}
          </Text>
        ) : null}
      </Pressable>
    );
  }
  return (
    <View className={cn(CARD, news.urgent && !acked && "border-warning-foreground/50")}>
      {news.items.map((item, index) => (
        <View
          // oxlint-disable-next-line react/no-array-index-key -- the hub's items never reorder and two may read alike
          key={`${index}:${item.title}`}
          className={cn("gap-2.5 p-4", index > 0 && "border-t border-border")}
        >
          <NewsItem item={item} environmentId={props.environmentId} thread={props.thread}>
            {index === news.items.length - 1 ? (
              <Chip
                label={acked ? gt`Mark unread` : gt`Mark read`}
                {...(acked ? {} : { icon: "checkmark" as const })}
                onPress={mark}
              />
            ) : null}
          </NewsItem>
        </View>
      ))}
    </View>
  );
}

function NewsItem(
  props: Place & { readonly item: HubNews["items"][number]; readonly children: ReactNode },
) {
  const gt = useGT();
  const { item, environmentId, thread } = props;
  const [whole, setWhole] = useState(false);
  const open = useOpenHubLink(environmentId, thread);
  const words = (text: string) => (
    <HubMarkdown environmentId={environmentId} thread={thread} text={text} />
  );
  const body = item.bodyMd ?? item.body ?? "";
  const folds = Boolean(item.previewMd?.trim());
  const links = newsLinks(item);
  return (
    <>
      {item.badge || item.source ? (
        <View className="flex-row items-center gap-2">
          {item.badge ? (
            <Text
              className={cn(
                "shrink-0 font-t3-bold text-xs",
                TONE[item.tone as keyof typeof TONE] ?? "text-foreground-secondary",
              )}
            >
              {item.badge}
            </Text>
          ) : null}
          <Text numberOfLines={1} className="min-w-0 flex-1 text-xs text-foreground-muted">
            {item.source}
          </Text>
        </View>
      ) : null}
      <Text selectable className="font-t3-bold text-base text-foreground">
        {item.title}
      </Text>
      {body.trim() ? words(folds && !whole ? item.previewMd! : body) : null}
      {folds ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: whole }}
          hitSlop={10}
          className="self-start active:opacity-60"
          onPress={() => setWhole(!whole)}
        >
          <Text className="font-t3-medium text-sm text-primary-text">
            {whole ? gt`Show less` : gt`Show more`}
          </Text>
        </Pressable>
      ) : null}
      {item.next ? (
        <View className="flex-row items-start gap-1.5">
          <View className="pt-1">
            <SymbolView name="chevron.right" size={12} tintColorClassName="accent-icon-subtle" />
          </View>
          <View className="min-w-0 flex-1">{words(item.nextMd ?? item.next)}</View>
        </View>
      ) : null}
      {item.checks === "passed" || item.checks === "failed" ? (
        <View className="flex-row items-center gap-1.5">
          <SymbolView
            name={item.checks === "passed" ? "checkmark.circle" : "xmark.circle"}
            size={14}
            tintColorClassName={
              item.checks === "passed" ? "accent-icon-muted" : "accent-danger-foreground"
            }
          />
          <Text
            className={cn(
              "text-xs",
              item.checks === "passed" ? "text-foreground-muted" : "text-danger-foreground",
            )}
          >
            {item.checks === "passed" ? gt`Checks passed` : gt`Checks failed`}
          </Text>
        </View>
      ) : null}
      {links.length > 0 || props.children ? (
        <View className="flex-row flex-wrap gap-2">
          {links.map((link, index) => (
            <Chip
              key={link.url}
              label={link.label}
              selected={item.kind === "needs_you" && index === 0}
              {...(link.web ? { trailingIcon: "arrow.up.right" as const } : {})}
              onPress={() =>
                link.web ? void tryOpenWebLink(link.url, "external-link") : open(link.url)
              }
            />
          ))}
          {props.children}
        </View>
      ) : null}
    </>
  );
}

const REF_ICONS: Readonly<Record<string, AppSymbolName>> = {
  thread: "bubble.left",
  message: "text.quote",
  board: "cpu",
};

function HandoffCard(props: Place & { readonly handoff: HubHandoff }) {
  const gt = useGT();
  const { handoff, environmentId, thread } = props;
  const open = useOpenHubLink(environmentId, thread);
  const changes =
    handoff.git_status === "applied"
      ? gt`Changes applied`
      : handoff.git_status === "saved_patch"
        ? gt`Changes saved as a patch`
        : "";
  return (
    <View className={cn(CARD, "gap-2.5 p-4")}>
      <Pressable
        accessibilityRole="link"
        disabled={!handoff.from}
        hitSlop={8}
        className="flex-row items-center gap-2 active:opacity-60"
        onPress={() => open(`backplane://thread/${handoff.from}`)}
      >
        <SymbolView name="arrow.turn.up.left" size={14} tintColorClassName="accent-icon-muted" />
        <Text numberOfLines={2} className="min-w-0 flex-1 font-t3-bold text-sm text-foreground">
          {handoff.from_machine
            ? gt`Moved from ${{ machine: handoff.from_machine }}: ${{ title: handoff.title }}`
            : gt`Handed over from ${{ title: handoff.title }}`}
        </Text>
      </Pressable>
      {handoff.git_branch || changes ? (
        <Text className="text-xs text-foreground-muted">
          {[handoff.git_branch, changes].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
      <HubMarkdown environmentId={environmentId} thread={thread} text={handoff.summary} />
      {handoff.note ? (
        <Text selectable className="border-l-2 border-border pl-3 text-sm text-foreground-muted">
          {handoff.note}
        </Text>
      ) : null}
      {handoff.patch_path ? (
        <Text selectable className="font-mono text-xs text-foreground-muted">
          {handoff.patch_path}
        </Text>
      ) : null}
      {handoff.refs && handoff.refs.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {handoff.refs.map((ref, index) => (
            <Chip
              // oxlint-disable-next-line react/no-array-index-key -- the references never reorder and one may be named twice
              key={`${index}:${ref.url}`}
              label={ref.label}
              icon={REF_ICONS[ref.kind] ?? "doc"}
              onPress={() => open(ref.url, handoff.from)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

interface Terms {
  readonly terms: ReadonlyArray<{ readonly key: string; readonly state: string }>;
}

function TerminalCard(
  props: Place & { readonly id: string; readonly terminal: NonNullable<HubEntry["term"]> },
) {
  const gt = useGT();
  const navigation = useNavigation();
  const { terminal, environmentId, thread } = props;
  const { value } = useThreadPanel<Terms>("term.list", environmentId, thread);
  const state = value?.terms.find(({ key }) => key === terminal.key)?.state ?? "";
  const end = commandEnd(state);
  const ends = {
    running: gt`Running`,
    finished: gt`Finished`,
    failed: gt`Failed`,
    stopped: gt`Stopped`,
  };
  const show = () => {
    const terminalId = `agent-${props.id}`;
    adoptTerminal({ threadId: thread, terminalId }, terminal.key, environmentId);
    navigation.navigate("ThreadTerminal", { environmentId, threadId: thread, terminalId });
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={gt`Opens the terminal`}
      className={cn(CARD, "flex-row items-center gap-3 p-4 active:opacity-70")}
      onPress={show}
    >
      <SymbolView name="terminal" size={18} tintColorClassName="accent-icon-muted" />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="font-t3-medium text-sm text-foreground">
          {terminal.title || gt`Terminal`}
        </Text>
        {terminal.cmd ? (
          <Text numberOfLines={1} className="font-mono text-xs text-foreground-muted">
            {terminal.cmd}
          </Text>
        ) : null}
      </View>
      {end ? (
        <Text
          className={cn(
            "text-xs",
            end === "failed" ? "text-danger-foreground" : "text-foreground-muted",
          )}
        >
          {ends[end]}
        </Text>
      ) : null}
      <SymbolView name="chevron.right" size={14} tintColorClassName="accent-chevron" />
    </Pressable>
  );
}
