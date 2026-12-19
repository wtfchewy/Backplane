/** Review comments on a board or a schematic, as `review.list` gives them: flat, oldest first. */
export interface ReviewComment {
  readonly id: string;
  readonly text: string;
  readonly by: string;
  /** Unix milliseconds. */
  readonly at: number;
  /** The comment this one answers, or "". */
  readonly parent: string;
  readonly resolved: boolean;
  readonly file: string;
  readonly layer: string;
  /** Millimetres. */
  readonly x: number;
  readonly y: number;
  readonly item: string;
}

export interface CommentThread {
  readonly comment: ReviewComment;
  readonly replies: ReadonlyArray<ReviewComment>;
}

/** The comments with their replies: the open ones first, each group oldest first. */
export function commentThreads(
  comments: ReadonlyArray<ReviewComment>,
): ReadonlyArray<CommentThread> {
  const threads = comments
    .filter(({ parent }) => parent === "")
    .map((comment) => ({
      comment,
      replies: comments.filter(({ parent }) => parent === comment.id),
    }));
  return [
    ...threads.filter(({ comment }) => !comment.resolved),
    ...threads.filter(({ comment }) => comment.resolved),
  ];
}

/** The open comments to pin on `design`, a file from the project's folder. */
export const pinsOn = (threads: ReadonlyArray<CommentThread>, design: string) =>
  design === ""
    ? []
    : threads.flatMap(({ comment }) =>
        !comment.resolved && comment.file === design ? [comment] : [],
      );

const millimetres = (value: number) => String(Math.round(value * 100) / 100);

/** Where a comment is, in the fewest words: its part, else its place. */
export const placeOf = (spot: Pick<ReviewComment, "x" | "y" | "item">) =>
  spot.item || `${millimetres(spot.x)}, ${millimetres(spot.y)} mm`;
