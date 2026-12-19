/**
 * Find in a thread. The page holds the whole conversation, so this is T3 Code's own search over
 * the text as the conversation draws it: hits are counted and numbered where they show.
 */
import type {
  OrchestrationV2SearchThreadInput,
  OrchestrationV2SearchThreadResult,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";
import { searchableMessageSegments } from "@t3tools/shared/threadFindText";
import {
  countThreadSearchOccurrences,
  findThreadSearchOccurrences,
} from "@t3tools/shared/threadSearch";

/** As many neighbours as the answer may name, so stepping needs no new search. */
const NAVIGATION_ENTRIES = 17;

type Found = NonNullable<OrchestrationV2SearchThreadResult["navigation"]>[number];

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/** How many letters and digits `a` and `b` share walking from `aAt` and `bAt`, skipping the rest. */
function sharedRun(a: string, aAt: number, b: string, bAt: number, step: 1 | -1): number {
  let shared = 0;
  for (;;) {
    while (a[aAt] !== undefined && !WORD_CHARACTER.test(a[aAt]!)) aAt += step;
    while (b[bAt] !== undefined && !WORD_CHARACTER.test(b[bAt]!)) bAt += step;
    if (a[aAt] === undefined || a[aAt] !== b[bAt]) return shared;
    shared++;
    aAt += step;
    bAt += step;
  }
}

/** A search's snippet is cut from the source; the hit it means is the one that reads most like it. */
function startOccurrence(
  segments: ReadonlyArray<string>,
  query: string,
  { near, occurrence: given }: NonNullable<OrchestrationV2SearchThreadInput["start"]>,
): number {
  if (!near) return given;
  const whole = segments.join("\n");
  let best = { occurrence: 0, shared: 0 };
  let occurrence = 0;
  let base = 0;
  for (const text of segments) {
    const lengths: Array<number> = [];
    for (const [index, offset] of findThreadSearchOccurrences(text, query, lengths).entries()) {
      const at = base + offset;
      const shared =
        sharedRun(near.before, near.before.length - 1, whole, at - 1, -1) +
        sharedRun(near.after, 0, whole, at + lengths[index]!, 1);
      if (shared > best.shared) best = { occurrence, shared };
      occurrence++;
    }
    base += text.length + 1;
  }
  return best.occurrence;
}

/** The entries around the active one, wrapping at the ends. */
function neighbours(found: ReadonlyArray<Found>, active: number): ReadonlyArray<Found> {
  if (found.length <= NAVIGATION_ENTRIES) return found;
  const before = Math.floor(NAVIGATION_ENTRIES / 2);
  return Array.from(
    { length: NAVIGATION_ENTRIES },
    (_, i) => found[(active + i - before + found.length) % found.length]!,
  );
}

export function findInThread(
  projection: OrchestrationV2ThreadProjection,
  input: OrchestrationV2SearchThreadInput,
  cwd: string | undefined,
): OrchestrationV2SearchThreadResult {
  const found: Array<Found> = [];
  let total = 0;
  let requested = input.index ?? 0;
  for (const item of projection.turnItems) {
    if (item.type !== "user_message" && item.type !== "assistant_message") continue;
    const isUser = item.type === "user_message";
    const segments =
      searchableMessageSegments(
        {
          role: isUser ? "user" : "assistant",
          text: item.text,
          streaming: !isUser && item.streaming,
          context: isUser && item.context ? { version: 1, records: [] } : undefined,
        },
        cwd,
        input.skills ?? [],
        input.theme,
      ) ?? [];
    const count = segments.reduce(
      (sum, text) => sum + countThreadSearchOccurrences(text, input.query),
      0,
    );
    if (input.index === undefined && input.start?.entryId === item.messageId) {
      requested = total + Math.min(startOccurrence(segments, input.query, input.start), count);
    }
    if (count === 0) continue;
    found.push({ entryId: item.messageId, runId: item.runId, startIndex: total, count });
    total += count;
  }
  if (total === 0) {
    return {
      snapshotSequence: 0,
      totalMatches: 0,
      activeIndex: 0,
      match: null,
      navigation: [],
      complete: true,
    };
  }
  const wrapped = (((requested + (input.offset ?? 0)) % total) + total) % total;
  const activeIndex = input.index === undefined ? wrapped : Math.min(requested, total - 1);
  const at = found.findLastIndex(({ startIndex }) => startIndex <= activeIndex);
  const { entryId, runId, startIndex } = found[at]!;
  return {
    snapshotSequence: 0,
    totalMatches: total,
    activeIndex,
    match: { entryId, runId, occurrence: activeIndex - startIndex },
    navigation: neighbours(found, at),
    complete: true,
  };
}
