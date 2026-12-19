/** Tells the hub what a thread's viewer draws, and answers the agent that asked for it. */
import type { HubConnection } from "../hub.ts";
import type { Drawing } from "../views.ts";

export interface ShownDrawing {
  readonly open: Drawing | "files" | "text";
  /** The drawing's name on the hub. */
  readonly key?: string;
  readonly part?: string;
  readonly file?: string;
  readonly dir?: string;
}

/** What an agent asked to have shown, as the hub pushed it. */
export interface Show {
  readonly thread: string;
  readonly view: string;
  readonly kind: string;
  readonly path: string;
  /** Empty when nobody waits for an answer. */
  readonly token: string;
}

/** The show each thread's viewer still has to draw. */
const asked = new Map<string, Show>();
const listeners = new Set<(hub: HubConnection, thread: string) => void>();

/** The view that is already on show reports itself again, so it can answer. */
export function onShowAsked(listener: (hub: HubConnection, thread: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function askShow(hub: HubConnection, show: Show): void {
  if (show.token !== "") asked.set(show.thread, show);
  for (const listener of listeners) listener(hub, show.thread);
}

function send(hub: HubConnection, thread: string, body: Readonly<Record<string, unknown>>): void {
  void hub.call("viewer.state", { thread, ...body }).catch(() => undefined);
}

const stateOf = (drawing: ShownDrawing) =>
  drawing.open === "gerbers" ? { ...drawing, open: "board", gerbers: true } : drawing;

const answerOf = ({ kind, path, token }: Show) => ({ kind, path, token });

/** A drawing is on screen. It answers the thread's open show when it is the view asked for. */
export function reportDrawing(hub: HubConnection, thread: string, drawing: ShownDrawing): void {
  const show = asked.get(thread);
  const answers = show?.view === drawing.open;
  if (answers) asked.delete(thread);
  send(hub, thread, {
    state: stateOf(drawing),
    ...(show && answers ? { show: answerOf(show) } : {}),
  });
}

/** The view an agent asked for cannot be drawn. */
export function reportFailure(hub: HubConnection, thread: string, view: string, why: string): void {
  const show = asked.get(thread);
  if (show?.view !== view) return;
  asked.delete(thread);
  refuseShow(hub, show, why);
}

export function answerShow(hub: HubConnection, show: Show, drawing: ShownDrawing): void {
  if (show.token === "") return;
  send(hub, show.thread, { state: stateOf(drawing), show: answerOf(show) });
}

export function refuseShow(hub: HubConnection, show: Show, refused: string): void {
  if (show.token === "") return;
  send(hub, show.thread, { show: answerOf(show), refused });
}
