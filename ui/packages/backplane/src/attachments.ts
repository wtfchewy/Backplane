/**
 * Files attached to messages.
 *
 * The hub takes a file only into a thread it knows, and a new chat has no thread until its
 * first message is sent. So an attached file stays on this device until then, and goes to the
 * thread's folder just before the message that names it.
 */
import type { ChatAttachment } from "@t3tools/contracts";
import { videoMimeType } from "@t3tools/shared/video";

import { undrawnImages } from "./entries.ts";
import type { HubConnection, HubEntry, HubRequest } from "./hub.ts";
import { randomUUID } from "./random.ts";

/** Sends the bytes it holds, and says what the hub answered. */
export type SendHeldFile = (
  request: HubRequest,
) => Promise<{ readonly status: number; readonly body: string }>;

const held = new Map<string, SendHeldFile>();

/** A large file on a slow link: only a transfer that never ends is given up. */
const UPLOAD_LIMIT_MS = 60 * 60_000;

export function holdId(): string {
  return `held_${randomUUID()}`;
}

export function holdUpload(id: string, send: SendHeldFile): void {
  held.set(id, send);
}

export function holdFile(id: string, file: File): void {
  holdUpload(id, async ({ url, headers }) => {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: file,
      signal: AbortSignal.timeout(UPLOAD_LIMIT_MS),
    });
    return { status: response.status, body: await response.text() };
  });
}

export function dropFile(id: string): void {
  held.delete(id);
}

export const isHeld = (id: string): boolean => held.has(id);

interface UploadReply {
  readonly attached?: string;
  readonly text?: string;
}

const replyOf = (body: string): UploadReply => {
  try {
    return JSON.parse(body) as UploadReply;
  } catch {
    return {};
  }
};

async function upload(
  hub: HubConnection,
  thread: string,
  attachment: ChatAttachment,
): Promise<string> {
  const send = held.get(attachment.id);
  if (!send) throw new Error(`${attachment.name} is no longer here to send. Attach it again.`);
  const query = new URLSearchParams({
    thread,
    key: randomUUID().slice(0, 8),
    name: attachment.name,
  });
  const { status, body } = await send(hub.request(`/attach?${query}`));
  const reply = replyOf(body);
  if (status !== 200 || !reply.attached) {
    throw new Error(reply.text ?? `${attachment.name} could not be sent (${status}).`);
  }
  return reply.attached;
}

/** Puts the files in the thread's folder and returns the lines that name them to the agent. */
export async function attachmentLines(
  hub: HubConnection,
  thread: string,
  attachments: ReadonlyArray<ChatAttachment>,
): Promise<string> {
  const lines: Array<string> = [];
  // One at a time, so the hub lists them in the order they were attached.
  for (const attachment of attachments) {
    lines.push(`[attachment: ${await upload(hub, thread, attachment)}]`);
  }
  return lines.join("\n");
}

// What the hub lists on a message

const PICTURE = "picture_";
const FILE = "file_";
const REPLY = "reply_";

const encode = (text: string) =>
  btoa(String.fromCodePoint(...new TextEncoder().encode(text)))
    .replace(/\+/gu, "-")
    .replace(/\//gu, "_")
    .replace(/=+$/u, "");

const decode = (text: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(text.replace(/-/gu, "+").replace(/_/gu, "/")), (char) =>
      char.charCodeAt(0),
    ),
  );

/** A message's files as the UI lists them; each id says where the hub keeps the file. */
export function attachmentsOf(
  entry: Pick<HubEntry, "attachments" | "attached">,
): ReadonlyArray<ChatAttachment> {
  return [
    ...(entry.attachments ?? []).map(({ id, name, mime, bytes }) => ({
      type: mime.startsWith("image/") ? ("image" as const) : ("file" as const),
      id: PICTURE + encode(id),
      name: name || "image",
      mimeType: mime,
      sizeBytes: bytes ?? 0,
    })),
    ...(entry.attached ?? []).map(({ name, path, bytes }) => ({
      type: "file" as const,
      id: FILE + encode(path),
      name,
      mimeType: videoMimeType({ name, mimeType: "" }) ?? "application/octet-stream",
      sizeBytes: bytes ?? 0,
    })),
  ];
}

interface ReplyPicture {
  readonly blob: string;
  readonly mime: string;
}

const replyPicture = (hub: HubConnection, entry: string, path: string) =>
  hub.call<ReplyPicture>("message.image", { entry, path, metaOnly: true });

/**
 * What a reply offers beside its text: the pictures it names and does not draw, as they were
 * when it was written, and the files that do not open here. A picture that was never made, or
 * is gone, is left as its path in the text.
 */
export async function replyAttachments(
  hub: HubConnection,
  entry: Pick<HubEntry, "id" | "images" | "text" | "files">,
): Promise<ReadonlyArray<ChatAttachment>> {
  const pictures = await Promise.all(
    undrawnImages(entry).map((path) =>
      replyPicture(hub, entry.id, path).then(
        ({ mime }) => ({
          type: "image" as const,
          id: REPLY + encode(JSON.stringify([entry.id, path])),
          name: path.split("/").at(-1) || path,
          mimeType: mime,
          sizeBytes: 0,
        }),
        () => null,
      ),
    ),
  );
  return [
    ...pictures.filter((picture) => picture !== null),
    ...attachmentsOf({
      attached: (entry.files ?? [])
        .filter(({ open }) => open === "download")
        .map(({ path, name, size }) => ({
          path,
          name,
          ...(size === undefined ? {} : { bytes: size }),
        })),
    }),
  ];
}

/** Where the page reads an attachment; null when it is neither held here nor the hub's. */
export async function attachmentPath(
  hub: HubConnection,
  id: string,
  inline: boolean,
): Promise<string | null> {
  if (id.startsWith(PICTURE)) {
    const { blob } = await hub.call<{ readonly blob: string }>("attachment.get", {
      id: decode(id.slice(PICTURE.length)),
      metaOnly: true,
    });
    return blob;
  }
  if (id.startsWith(REPLY)) {
    const [entry, path] = JSON.parse(decode(id.slice(REPLY.length))) as [string, string];
    return (await replyPicture(hub, entry, path)).blob;
  }
  if (id.startsWith(FILE)) {
    return filePathOf(decode(id.slice(FILE.length)), inline);
  }
  return isHeld(id) ? filePathOf(id, inline) : null;
}

export const filePathOf = (path: string, inline = false) =>
  `/file?${new URLSearchParams({ path, ...(inline ? { inline: "1" } : {}) })}`;
