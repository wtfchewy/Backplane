/**
 * What a message carries beside its words: terminal lines, code comments, quotes, threads.
 *
 * In the composer these are chips, kept as links into a list of records. The hub keeps plain
 * text that every client and every agent reads, so a chip is sent as its `[label]` and its
 * record goes in one block under the text. The hub hides that block where it shows the message
 * and hands it back as `context`, from which the chips are made again.
 */
import {
  ComposerContextRecord,
  type AssistantCitation,
  type ChatAttachment,
  type EnvironmentId,
  MessageId,
  type OrchestrationMessageContext,
  type ResponseContextRecord,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import { collectAssistantCitations } from "@t3tools/shared/assistantCitations";
import {
  collectComposerContextReferences,
  formatComposerContextReference,
  replaceComposerContextReferences,
  sanitizeComposerContextLabel,
  stripAttachmentOnlyBootstrapPrompt,
  threadContextRecord,
  toKindScopedComposerContextId,
} from "@t3tools/shared/composerContextReferences";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { HubEntry } from "./hub.ts";

const OPEN = "<attached_context>";
const CLOSE = "</attached_context>";
const INTRO =
  "What the person attached to this message, as reference. A [label] in the text names each one.";

const encodeRecord = Schema.encodeSync(Schema.fromJsonString(ComposerContextRecord));
const decodeRecord = Schema.decodeUnknownOption(Schema.fromJsonString(ComposerContextRecord));

export interface OutgoingMessage {
  readonly text: string;
  readonly replyTo: { readonly id: string; readonly text: string } | null;
}

const REPLY_LABEL_MAX_CHARS = 64;

function replyRecord(
  input: Pick<ResponseContextRecord, "citation" | "itemId">,
): ResponseContextRecord {
  return {
    version: 1,
    kind: "response",
    contextId: toKindScopedComposerContextId("response", input.citation.messageId),
    label: sanitizeComposerContextLabel(
      // By characters, so that the cut never splits one.
      Array.from(input.citation.text).slice(0, REPLY_LABEL_MAX_CHARS).join(""),
      "response",
    ),
    ...input,
  };
}

/** An excerpt of an earlier reply, as a quote with the person's note under it. */
function quoteOf({ text, comment }: AssistantCitation): string {
  const quoted = text
    .trim()
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return comment?.trim() ? `${quoted}\n\n${comment.trim()}` : quoted;
}

function withQuotes(text: string): string {
  let result = "";
  let cursor = 0;
  for (const { start, end, citation } of collectAssistantCitations(text)) {
    result += `${text.slice(cursor, start).trimEnd()}\n\n${quoteOf(citation)}\n\n`;
    cursor = end;
    while (text[cursor] === " ") cursor++;
  }
  return result + text.slice(cursor);
}

/**
 * The composer's message as the hub takes it. `threadWord` gives the hub's own word for a
 * thread (`>route-usb`), which every client draws as a link and the agent can follow.
 */
export function outgoingMessage(
  input: {
    readonly text: string;
    readonly context?: OrchestrationMessageContext | undefined;
  },
  threadWord: (threadId: string) => string | undefined = () => undefined,
): OutgoingMessage {
  const prompt = stripAttachmentOnlyBootstrapPrompt(input.text);
  const records = new Map(input.context?.records.map((record) => [record.contextId, record]));
  const references = collectComposerContextReferences(prompt);
  const isFile = (kind: string) => kind === "image" || kind === "file";
  const filesOnly =
    references.every(({ kind }) => isFile(kind)) &&
    replaceComposerContextReferences(prompt, () => "").trim() === "";

  let replyTo: OutgoingMessage["replyTo"] = null;
  const carried = new Map<string, string>();
  const text = replaceComposerContextReferences(prompt, ({ kind, contextId, label }) => {
    const record = records.get(contextId);
    if (record?.kind === "response" && "citation" in record) {
      replyTo = { id: record.citation.messageId, text: record.citation.text };
      return "";
    }
    if (isFile(kind)) return filesOnly ? "" : `[${label}]`;
    if (record?.kind === "thread" && "threadId" in record) {
      const word = threadWord(record.threadId);
      if (word) return word;
    }
    // Written as JSON, a record cannot hold the closing tag once `<` is escaped.
    if (record)
      carried.set(contextId, encodeRecord({ ...record, label }).replace(/</gu, "\\u003c"));
    return `[${label}]`;
  });
  const block =
    carried.size === 0
      ? ""
      : `\n\n${OPEN}\n${INTRO}\n${[...carried.values()].join("\n")}\n${CLOSE}`;
  return { text: withQuotes(text).trim() + block, replyTo };
}

/** The threads a message points at, whose words are asked of the hub before it is sent. */
export function threadsNamedIn(context: OrchestrationMessageContext | undefined) {
  return (context?.records ?? []).flatMap((record) =>
    record.kind === "thread" && "threadId" in record
      ? [{ id: String(record.threadId), title: record.title }]
      : [],
  );
}

function recordsIn(block: string | undefined): ReadonlyArray<ComposerContextRecord> {
  return (block ?? "")
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .flatMap((line) => Option.toArray(decodeRecord(line)));
}

/** A hub message with its chips back: the text links to records again. */
export function incomingMessage(
  entry: Pick<HubEntry, "text" | "context" | "replyTo" | "refs">,
  attachments: ReadonlyArray<ChatAttachment>,
  thread: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId },
): { readonly text: string; readonly context?: OrchestrationMessageContext } {
  const used = new Map<string, ComposerContextRecord>();
  const link = (record: ComposerContextRecord) => {
    used.set(record.contextId, record);
    return formatComposerContextReference(record);
  };

  const byLabel = new Map<string, Array<ComposerContextRecord>>();
  const name = (record: ComposerContextRecord) => {
    const queue = byLabel.get(record.label) ?? [];
    byLabel.set(record.label, [...queue, record]);
  };
  for (const record of recordsIn(entry.context)) name(record);
  for (const attachment of attachments) {
    if (attachment.type !== "image" && attachment.type !== "file") continue;
    const { type, name: file, mimeType, sizeBytes } = attachment;
    const base = {
      version: 1 as const,
      contextId: toKindScopedComposerContextId(type, attachment.id),
      label: sanitizeComposerContextLabel(file, type),
      attachmentId: attachment.id,
      name: file,
      mimeType,
      sizeBytes,
    };
    name(type === "image" ? { ...base, kind: "image" } : { ...base, kind: "file" });
  }
  let text = entry.text.replace(/\[([^[\]\n]+)\](?!\()/gu, (source, label: string) => {
    const queue = byLabel.get(sanitizeComposerContextLabel(label, "file"));
    const record = queue?.[0];
    if (!queue || !record) return source;
    // Two chips can share a label; the last one stands for any that follow.
    if (queue.length > 1) queue.shift();
    return link(record);
  });

  for (const ref of entry.refs ?? []) {
    if (ref.kind !== "thread" || !ref.id) continue;
    const at = text.indexOf(ref.word);
    if (at === -1) continue;
    const record = threadContextRecord(
      { environmentId: thread.environmentId, threadId: ThreadId.make(ref.id) },
      ref.label || ref.word,
    );
    text = text.slice(0, at) + link(record) + text.slice(at + ref.word.length);
  }

  const quote = entry.replyTo?.quote.trim();
  if (entry.replyTo && quote) {
    const record = replyRecord({
      citation: {
        version: 1,
        ...thread,
        messageId: MessageId.make(entry.replyTo.id),
        text: quote,
        start: 0,
        end: quote.length,
        prefix: "",
        suffix: "",
      },
      itemId: TurnItemId.make(entry.replyTo.id),
    });
    text = `${link(record)} ${text}`;
  }
  return used.size === 0
    ? { text }
    : { text, context: { version: 1, records: [...used.values()] } };
}
