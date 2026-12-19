/**
 * Comments on a board or a schematic: pinned where they were left, and listed in the header's
 * popover. The agent reads the open ones with its next message.
 */
import { useGT } from "gt-react";
import { CheckIcon, MessageSquareIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Textarea } from "~/components/ui/textarea";
import { cn } from "~/lib/utils";
import type { HubConnection } from "@t3tools/backplane/hub";
import { showRefusal } from "../threads/failed";
import { useThreadPanel } from "../threads/useThreadPanel";
import {
  commentThreads,
  pinsOn,
  placeOf,
  type CommentThread,
  type ReviewComment,
} from "@t3tools/backplane/hardware/comments";
import { isProjectHome } from "@t3tools/backplane/views";
import type { HardwareViewer, Spot, ViewerState } from "@t3tools/backplane/hardware/viewer";

type Ask = (op: string, more: Readonly<Record<string, unknown>>) => Promise<boolean>;

export interface Review {
  readonly threads: ReadonlyArray<CommentThread>;
  readonly ask: Ask;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  /** The place a new comment is about. */
  readonly spot: Spot | null;
  readonly commentOn: (spot: Spot | null) => void;
  /** The comment whose pin was pressed. */
  readonly shown: string;
  readonly show: (id: string) => void;
}

const NONE: ReadonlyArray<ReviewComment> = [];

export function useReview(hub: HubConnection, thread: string): Review {
  const gt = useGT();
  const { value, refresh } = useThreadPanel<{
    readonly comments: ReadonlyArray<ReviewComment>;
  }>("review.list", isProjectHome(thread) ? null : thread);
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [shown, setShown] = useState("");
  const ask: Ask = (op, more) =>
    hub.call("review.comment", { thread, op, ...more }).then(
      () => {
        refresh();
        return true;
      },
      (error: unknown) => {
        showRefusal(gt`Could not save the comment`)(error);
        return false;
      },
    );
  return {
    threads: commentThreads(value?.comments ?? NONE),
    ask,
    open,
    setOpen: (next) => {
      setOpen(next);
      if (next) return;
      setSpot(null);
      setShown("");
    },
    spot,
    commentOn: (next) => {
      setSpot(next);
      setShown("");
      setOpen(true);
    },
    shown,
    show: (id) => {
      setShown(id);
      setOpen(true);
    },
  };
}

/** Over the drawing, moved with it outside React: a pan draws every frame. */
export function CommentPins({
  viewer,
  state,
  review,
}: {
  readonly viewer: Pick<HardwareViewer, "lookAt" | "onDraw" | "toScreen">;
  readonly state: ViewerState;
  readonly review: Review;
}) {
  const gt = useGT();
  const layer = useRef<HTMLDivElement>(null);
  const pins = state.against ? [] : pinsOn(review.threads, state.design);
  const { spot } = review;
  const places = [...pins, ...(spot ? [spot] : [])].map(({ x, y }) => `${x} ${y}`).join(";");
  useEffect(() => {
    const move = () => {
      for (const pin of layer.current?.children ?? []) {
        if (!(pin instanceof HTMLElement)) continue;
        const at = viewer.toScreen(Number(pin.dataset.x), Number(pin.dataset.y));
        pin.style.visibility = at ? "visible" : "hidden";
        if (at) pin.style.translate = `${at[0]}px ${at[1]}px`;
      }
    };
    move();
    return viewer.onDraw(move);
  }, [viewer, places]);
  if (state.status.kind !== "ready") return null;
  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 overflow-hidden">
      {pins.map((pin, index) => (
        <button
          type="button"
          key={pin.id}
          data-x={pin.x}
          data-y={pin.y}
          title={pin.text}
          aria-label={gt`Comment ${{ number: index + 1 }}: ${{ text: pin.text }}`}
          className={cn(
            "pointer-events-auto invisible absolute -top-6 left-0 flex size-6 items-center justify-center rounded-full rounded-bl-none border border-background bg-primary font-medium text-primary-foreground text-xs shadow-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
            review.shown === pin.id && "ring-2 ring-ring",
          )}
          onClick={() => review.show(pin.id)}
        >
          {index + 1}
        </button>
      ))}
      {spot ? (
        <span
          aria-hidden
          data-x={spot.x}
          data-y={spot.y}
          className="invisible absolute -top-6 left-0 size-6 rounded-full rounded-bl-none border-2 border-primary bg-background/60 shadow-md"
        />
      ) : null}
    </div>
  );
}

export function CommentsPopover({
  viewer,
  state,
  review,
}: {
  readonly viewer: Pick<HardwareViewer, "lookAt" | "onDraw" | "toScreen">;
  readonly state: ViewerState;
  readonly review: Review;
}) {
  const gt = useGT();
  const { threads, spot } = review;
  const openCount = threads.filter(({ comment }) => !comment.resolved).length;
  const pins = pinsOn(threads, state.design);
  const label = gt`Comments`;
  return (
    <Popover open={review.open} onOpenChange={review.setOpen}>
      <SharedTooltipTrigger
        label={label}
        render={
          <PopoverTrigger
            render={
              <Button
                variant="ghost-muted"
                size={openCount === 0 ? "icon-sm" : "sm"}
                aria-label={label}
              />
            }
          />
        }
      >
        <MessageSquareIcon />
        {openCount === 0 ? null : <span className="tabular-nums">{openCount}</span>}
      </SharedTooltipTrigger>
      <PopoverPopup align="end" padding="compact" width="md" aria-label={label}>
        <div className="flex flex-col gap-3">
          {threads.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {gt`No comments yet. Right-click a place on the drawing to comment there. The agent reads open comments with its next message.`}
            </p>
          ) : (
            <ul className="-mx-1 flex max-h-96 flex-col gap-3 overflow-y-auto px-1">
              {threads.map((thread) => (
                <CommentItem
                  key={thread.comment.id}
                  thread={thread}
                  number={pins.indexOf(thread.comment) + 1}
                  shown={review.shown === thread.comment.id}
                  ask={review.ask}
                  onLook={() => {
                    review.show(thread.comment.id);
                    viewer.lookAt(thread.comment);
                  }}
                />
              ))}
            </ul>
          )}
          {spot ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
                <span className="truncate">{gt`New comment on ${{ place: placeOf(spot) }}`}</span>
                <Button
                  variant="ghost-muted"
                  size="icon-micro"
                  aria-label={gt`Cancel`}
                  onClick={() => review.setOpen(false)}
                >
                  <XIcon />
                </Button>
              </div>
              <Write
                key={`${spot.x} ${spot.y}`}
                label={gt`Comment`}
                placeholder={gt`What should change here?`}
                onSend={async (text) => {
                  const saved = await review.ask("add", { text, file: state.design, ...spot });
                  if (saved) review.commentOn(null);
                  return saved;
                }}
              />
            </div>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function CommentItem({
  thread: { comment, replies },
  number,
  shown,
  ask,
  onLook,
}: {
  readonly thread: CommentThread;
  /** Its pin's number; 0 without one. */
  readonly number: number;
  readonly shown: boolean;
  readonly ask: Ask;
  readonly onLook: () => void;
}) {
  const gt = useGT();
  const [replying, setReplying] = useState(false);
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (shown) item.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);
  const { id, resolved } = comment;
  const name = comment.file.split("/").at(-1) ?? "";
  return (
    <li
      ref={item}
      className={cn("flex flex-col gap-1 rounded-md p-1.5 text-sm", shown && "bg-accent")}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={number === 0}
          title={comment.file}
          className="min-w-0 flex-1 truncate text-left text-muted-foreground text-xs enabled:hover:text-foreground"
          onClick={onLook}
        >
          {number === 0 ? `${name} · ${placeOf(comment)}` : `${number} · ${placeOf(comment)}`}
        </button>
        <Button
          variant="ghost-muted"
          size="icon-micro"
          aria-label={resolved ? gt`Reopen` : gt`Resolve`}
          title={resolved ? gt`Reopen` : gt`Resolve`}
          onClick={() => void ask(resolved ? "reopen" : "resolve", { id })}
        >
          {resolved ? <RotateCcwIcon /> : <CheckIcon />}
        </Button>
        <Button
          variant="ghost-muted"
          size="icon-micro"
          aria-label={gt`Delete`}
          title={gt`Delete`}
          onClick={() => void ask("drop", { id })}
        >
          <Trash2Icon />
        </Button>
      </div>
      <Said comment={comment} muted={resolved} />
      {replies.length === 0 ? null : (
        <ul className="ms-1 flex flex-col gap-1 border-s ps-2">
          {replies.map((reply) => (
            <li key={reply.id}>
              <Said comment={reply} muted={resolved} />
            </li>
          ))}
        </ul>
      )}
      {resolved ? null : replying ? (
        <Write
          label={gt`Reply`}
          placeholder={gt`Reply`}
          onCancel={() => setReplying(false)}
          onSend={async (text) => {
            const { file, layer, x, y } = comment;
            const saved = await ask("add", { text, parent: id, file, layer, x, y });
            if (saved) setReplying(false);
            return saved;
          }}
        />
      ) : (
        <Button
          variant="ghost-muted"
          size="xs"
          className="self-start"
          onClick={() => setReplying(true)}
        >
          {gt`Reply`}
        </Button>
      )}
    </li>
  );
}

function Said({ comment, muted }: { readonly comment: ReviewComment; readonly muted: boolean }) {
  const gt = useGT();
  return (
    <p className={cn("whitespace-pre-wrap break-words", muted && "text-muted-foreground")}>
      {comment.by === "person" ? null : (
        <span className="font-medium">{`${comment.by || gt`Agent`}: `}</span>
      )}
      {comment.text}
    </p>
  );
}

function Write({
  label,
  placeholder,
  onSend,
  onCancel,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly onSend: (text: string) => Promise<boolean>;
  readonly onCancel?: () => void;
}) {
  const gt = useGT();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const send = () => {
    if (text.trim() === "" || sending) return;
    setSending(true);
    void onSend(text.trim()).then(() => setSending(false));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Textarea
        autoFocus
        size="sm"
        rows={2}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="flex justify-end gap-1.5">
        {onCancel ? (
          <Button variant="ghost" size="xs" onClick={onCancel}>
            {gt`Cancel`}
          </Button>
        ) : null}
        <Button size="xs" disabled={text.trim() === "" || sending} onClick={send}>
          {label}
        </Button>
      </div>
    </div>
  );
}
