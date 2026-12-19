import {
  placeOf,
  type CommentThread,
  type ReviewComment,
} from "@t3tools/backplane/hardware/comments";
import { useGT } from "gt-react-native";
import { use, useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { RowPressable } from "../../components/ui/RowPressable";
import { cn } from "../../lib/cn";
import { InspectorSheetContext } from "../layout/workspace-inspector-sheet";
import { SidePane } from "./panes";
import type { Review } from "./useReview";

export function CommentsPane(props: {
  readonly review: Review;
  /** The file on show, for a new comment. */
  readonly design: string;
  /** The comments with a pin on the drawing, in the order of their numbers. */
  readonly pins: ReadonlyArray<ReviewComment>;
  readonly onLook: (comment: ReviewComment) => void;
}) {
  const gt = useGT();
  const close = use(InspectorSheetContext);
  const { review, pins } = props;
  const { spot, threads } = review;
  return (
    <SidePane title={gt`Comments`}>
      {spot ? (
        <View className="gap-2">
          <Text textRole="footnote" className="px-1 text-foreground-muted">
            {gt`New comment on ${{ place: placeOf(spot) }}`}
          </Text>
          <Write
            key={`${spot.x} ${spot.y}`}
            label={gt`Comment`}
            placeholder={gt`What should change here?`}
            onCancel={() => review.commentOn(null)}
            onSend={async (text) => {
              const saved = await review.ask("add", { text, file: props.design, ...spot });
              if (saved) review.commentOn(null);
              return saved;
            }}
          />
        </View>
      ) : null}
      {threads.length === 0 ? (
        <Text textRole="footnote" className="px-1 text-foreground-muted">
          {gt`No comments yet. Touch and hold a place on the drawing to comment there. The agent reads open comments with its next message.`}
        </Text>
      ) : (
        <View className="gap-3">
          {threads.map((thread) => (
            <CommentCard
              key={thread.comment.id}
              thread={thread}
              number={pins.indexOf(thread.comment) + 1}
              shown={review.shown === thread.comment.id}
              ask={review.ask}
              onLook={() => {
                review.show(thread.comment.id);
                props.onLook(thread.comment);
                close?.();
              }}
            />
          ))}
        </View>
      )}
    </SidePane>
  );
}

function CommentCard({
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
  readonly ask: Review["ask"];
  readonly onLook: () => void;
}) {
  const gt = useGT();
  const [replying, setReplying] = useState(false);
  const { id, resolved } = comment;
  const name = comment.file.split("/").at(-1) ?? "";
  const place = placeOf(comment);
  return (
    <View
      className={cn(
        "gap-2 overflow-hidden rounded-2xl border bg-grouped-card p-3",
        shown ? "border-primary" : "border-border-subtle",
      )}
    >
      <View className="flex-row items-center gap-1">
        <RowPressable
          accessibilityRole="button"
          disabled={number === 0}
          onPress={onLook}
          className="min-w-0 flex-1 py-1"
        >
          <Text textRole="footnote" numberOfLines={1} className="text-foreground-muted">
            {number === 0 ? `${name} · ${place}` : `${number} · ${place}`}
          </Text>
        </RowPressable>
        <IconButton
          accessibilityLabel={resolved ? gt`Reopen` : gt`Resolve`}
          icon={resolved ? "arrow.counterclockwise" : "checkmark"}
          onPress={() => void ask(resolved ? "reopen" : "resolve", { id })}
        />
        <IconButton
          accessibilityLabel={gt`Delete`}
          icon="trash"
          onPress={() => void ask("drop", { id })}
        />
      </View>
      <Said comment={comment} muted={resolved} />
      {replies.map((reply) => (
        <View key={reply.id} className="border-l border-border pl-3">
          <Said comment={reply} muted={resolved} />
        </View>
      ))}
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
        <View className="-ml-3">
          <Button tone="text" size="compact" label={gt`Reply`} onPress={() => setReplying(true)} />
        </View>
      )}
    </View>
  );
}

function Said({ comment, muted }: { readonly comment: ReviewComment; readonly muted: boolean }) {
  const gt = useGT();
  return (
    <Text selectable textRole="body" className={muted ? "text-foreground-muted" : undefined}>
      {comment.by === "person" ? null : (
        <Text className="font-t3-medium">{`${comment.by || gt`Agent`}: `}</Text>
      )}
      {comment.text}
    </Text>
  );
}

function Write(props: {
  readonly label: string;
  readonly placeholder: string;
  readonly onSend: (text: string) => Promise<boolean>;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const send = () => {
    setSending(true);
    void props.onSend(text.trim()).then(() => setSending(false));
  };
  return (
    <View className="gap-2">
      <AppTextInput
        autoFocus
        multiline
        accessibilityLabel={props.label}
        placeholder={props.placeholder}
        value={text}
        onChangeText={setText}
        className="min-h-20"
      />
      <View className="flex-row justify-end gap-2">
        <Button tone="text" size="compact" label={gt`Cancel`} onPress={props.onCancel} />
        <Button
          tone="primary"
          size="compact"
          label={props.label}
          loading={sending}
          disabled={text.trim() === ""}
          onPress={send}
        />
      </View>
    </View>
  );
}
