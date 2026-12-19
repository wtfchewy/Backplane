/** Buying a project's boards: the button the hub offers on a thread, and an order's progress. */
import { useNavigate } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { cn } from "~/lib/utils";
import { liveHub } from "@t3tools/backplane/connection";
import { type BuyOffer, startOrder, type ThreadOrder } from "@t3tools/backplane/threadPanels";
import { showRefusal } from "./failed";
import { useThreadPanel } from "./useThreadPanel";

export function BuyButton(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  // A browser paired from another device may not order, and the hub offers it nothing.
  const { value } = useThreadPanel<BuyOffer>("thread.buy", props.thread);
  return value?.buy ? <OrderButton {...props} buy={value.buy} /> : null;
}

/** The hub's offer to order, for the thread it buys from. */
export function OrderButton(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly buy: NonNullable<BuyOffer["buy"]>;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const buy = () => {
    const hub = liveHub();
    if (!hub) return;
    setBusy(true);
    void startOrder(hub, props.thread)
      .then(
        (thread) =>
          navigate({
            to: "/$environmentId/$threadId",
            params: { environmentId: props.environmentId, threadId: thread },
          }),
        showRefusal(gt`Could not start the order`),
      )
      .finally(() => setBusy(false));
  };
  return (
    <SharedTooltipTrigger
      render={
        <Button size="xs" variant="outline" className="shrink-0" disabled={busy} onClick={buy} />
      }
      label={<div className="max-w-72 whitespace-pre-line">{props.buy.tip}</div>}
    >
      {props.buy.label}
    </SharedTooltipTrigger>
  );
}

export function OrderSection({ thread }: { readonly thread: string }) {
  const order = useThreadPanel<ThreadOrder>("thread.order", thread).value?.order;
  if (!order) return null;
  const notes = [order.line, order.waiting, order.customs].filter(Boolean);
  return (
    <ThreadDetailsSection headingId="thread-details-order-heading" title={order.name}>
      <ol className="flex flex-col py-0.5">
        {order.steps.map((step) => (
          <li
            key={step.label}
            aria-current={step.mark === "on" ? "step" : undefined}
            className={cn(
              "flex items-center gap-2.5 px-2.5 py-1 text-[13px]",
              step.mark === "on" ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            <span className="flex size-3.5 shrink-0 items-center justify-center">
              {step.mark === "done" ? (
                <CheckIcon aria-hidden className="size-3.5 text-success" />
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    "size-2 rounded-full",
                    step.mark === "on" ? "bg-info" : "bg-muted-foreground/30",
                  )}
                />
              )}
            </span>
            {step.label}
            {step.mark === "done" ? (
              <span className="sr-only">
                <T>Done</T>
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {notes.map((note) => (
        <p key={note} className="px-2.5 py-1 text-xs text-muted-foreground">
          {note}
        </p>
      ))}
      {order.total || order.pay ? (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
          <span className="text-[13px] font-medium tabular-nums">{order.total}</span>
          {order.pay && /^https?:\/\//u.test(order.pay) ? (
            <Button
              size="xs"
              render={<a href={order.pay} target="_blank" rel="noopener noreferrer" />}
            >
              {order.label}
            </Button>
          ) : null}
        </div>
      ) : null}
    </ThreadDetailsSection>
  );
}
