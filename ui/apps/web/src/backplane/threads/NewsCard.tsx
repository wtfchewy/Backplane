/** News a bot passed on (a thread done, a pull request merged, a question): one card, or several in one. */
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  CheckIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleXIcon,
  ExternalLinkIcon,
} from "lucide-react";
import { useState } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { liveHub } from "@t3tools/backplane/connection";
import type { HubNews } from "@t3tools/backplane/hub";
import { useOpenHubLink } from "../links";
import { newsLinks } from "@t3tools/backplane/entries";
import { showRefusal } from "./failed";

type Item = HubNews["items"][number];

const TONE = {
  warn: "warning",
  ok: "success",
  accent: "info",
  bad: "error",
} as const;

interface Place {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}

export function NewsCard(props: Place & { readonly id: string; readonly news: HubNews }) {
  const gt = useGT();
  const { id, news } = props;
  const [opened, setOpened] = useState(false);
  const acked = news.acked === true;
  const first = news.items[0];
  if (!first) return null;
  const mark = () => {
    setOpened(false);
    void liveHub()
      ?.call("push.ack", { id, acked: !acked })
      .catch(showRefusal(gt`Could not mark this`));
  };
  if (acked && !opened) {
    return (
      <button
        type="button"
        className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left text-muted-foreground text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpened(true)}
      >
        <CheckIcon aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{first.title}</span>
        {news.items.length > 1 ? (
          <span className="shrink-0 tabular-nums">
            {gt`and ${{ count: news.items.length - 1 }} more`}
          </span>
        ) : null}
      </button>
    );
  }
  return (
    <div
      className={cn(
        "flex flex-col divide-y divide-border rounded-xl border bg-card",
        news.urgent && !acked && "border-warning/50",
      )}
    >
      {news.items.map((item, index) => (
        <NewsItem
          key={`${index}:${item.title}`}
          item={item}
          environmentId={props.environmentId}
          thread={props.thread}
          mark={
            index === 0 ? (
              <Button size="xs" variant="ghost-muted" onClick={mark}>
                {acked ? null : <CheckIcon />}
                {acked ? gt`Mark unread` : gt`Mark read`}
              </Button>
            ) : null
          }
        />
      ))}
    </div>
  );
}

function NewsItem(props: Place & { readonly item: Item; readonly mark: React.ReactNode }) {
  const gt = useGT();
  const { item } = props;
  const [whole, setWhole] = useState(false);
  const open = useOpenHubLink(props.environmentId, props.thread);
  const words = (text: string, className?: string) => (
    <ChatMarkdown className={cn("text-sm", className)} text={text} cwd={undefined} />
  );
  const body = item.bodyMd ?? item.body ?? "";
  const folds = Boolean(item.previewMd?.trim());
  const links = newsLinks(item);
  return (
    <section className="flex flex-col gap-2 p-3">
      <div className="flex min-h-6 items-center gap-2">
        {item.badge ? (
          <Badge size="sm" variant={TONE[item.tone as keyof typeof TONE] ?? "outline"}>
            {item.badge}
          </Badge>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-muted-foreground text-xs">{item.source}</span>
        {props.mark}
      </div>
      {words(item.titleMd ?? item.title, "font-medium")}
      {body.trim() ? words(folds && !whole ? item.previewMd! : body, "text-foreground/80") : null}
      {folds ? (
        <Button
          size="xs"
          variant="ghost-muted"
          className="-ms-2 self-start"
          aria-expanded={whole}
          onClick={() => setWhole(!whole)}
        >
          {whole ? gt`Show less` : gt`Show more`}
        </Button>
      ) : null}
      {item.next ? (
        <div className="flex items-start gap-1.5 text-sm">
          <ChevronRightIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          {words(item.nextMd ?? item.next)}
        </div>
      ) : null}
      {links.length > 0 || item.checks ? (
        <div className="flex flex-wrap items-center gap-2">
          {links.map((link, index) => {
            const variant = item.kind === "needs_you" && index === 0 ? "default" : "outline";
            return link.web ? (
              <Button
                key={link.url}
                size="xs"
                variant={variant}
                render={<a href={link.url} target="_blank" rel="noopener noreferrer" />}
              >
                {link.label}
                <ExternalLinkIcon />
              </Button>
            ) : (
              <Button key={link.url} size="xs" variant={variant} onClick={() => open(link.url)}>
                {link.label}
              </Button>
            );
          })}
          {item.checks === "passed" ? (
            <span className="flex items-center gap-1 text-success-foreground text-xs">
              <CircleCheckIcon aria-hidden className="size-3.5" />
              {gt`Checks passed`}
            </span>
          ) : item.checks === "failed" ? (
            <span className="flex items-center gap-1 text-destructive-foreground text-xs">
              <CircleXIcon aria-hidden className="size-3.5" />
              {gt`Checks failed`}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
