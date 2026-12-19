/** Edits a mechanical part in SolidCraft, over the whole window; it installs SolidCraft first. */
import { useGT } from "gt-react";
import { CircleAlertIcon, WrenchIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "~/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Spinner } from "~/components/ui/spinner";
import { useTheme } from "~/hooks/useTheme";

import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { showRefusal } from "../threads/failed";
import {
  cadEditorEvent,
  cadEditorUrl,
  type CadEditorEvent,
  type CadEditorStatus,
  type CadLink,
} from "@t3tools/backplane/hardware/cadEditor";

export interface CadPart {
  readonly path: string;
  readonly links: ReadonlyArray<CadLink>;
}

export function CadEditorDialog({
  hub,
  thread,
  part,
  onClose,
}: {
  readonly hub: HubConnection;
  readonly thread: string;
  /** Null while nothing is edited. */
  readonly part: CadPart | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  // The person pressed or typed in the editor since it opened or last saved.
  const [touched, setTouched] = useState(false);
  const [asking, setAsking] = useState(false);
  const leave = () => {
    setAsking(false);
    setTouched(false);
    onClose();
  };
  const close = () => (touched ? setAsking(true) : leave());
  return (
    <>
      <Dialog open={part !== null} onOpenChange={(open) => (open ? undefined : close())}>
        <DialogPopup
          showCloseButton={false}
          bottomStickOnMobile={false}
          className="row-span-full row-start-1 h-full w-full max-w-none overflow-hidden"
        >
          {part ? (
            <Editor
              key={part.path}
              hub={hub}
              thread={thread}
              part={part}
              onTouched={setTouched}
              onClose={close}
            />
          ) : null}
        </DialogPopup>
      </Dialog>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{gt`Close the editor?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {gt`Changes you made since the last save will be lost.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              {gt`Keep editing`}
            </AlertDialogClose>
            <Button variant="destructive" onClick={leave}>
              {gt`Close without saving`}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

function Editor({
  hub,
  thread,
  part,
  onTouched,
  onClose,
}: {
  readonly hub: HubConnection;
  readonly thread: string;
  readonly part: CadPart;
  readonly onTouched: (touched: boolean) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const frame = useRef<HTMLIFrameElement>(null);
  const { status, failure, install, retry } = useCadEditorStatus(hub);
  const [said, setSaid] = useState<CadEditorEvent>({ kind: "loading", percent: null });
  const [opened, setOpened] = useState(false);
  const copy = status?.copy === true;
  const name = part.path.split("/").at(-1) ?? part.path;
  const refused = useEffectEvent((text: string) =>
    showRefusal(gt`Could not save ${{ name }}`)(text),
  );

  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      const next = cadEditorEvent(event.data);
      if (!next) return;
      setSaid(next);
      if (next.kind === "ready") setOpened(true);
      if (next.kind === "saved") onTouched(false);
      if (next.kind === "failed" && next.saving) refused(next.text);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [onTouched]);

  const editing = opened && !copy;
  useEffect(() => {
    const inside = frame.current?.contentWindow;
    if (!editing || !inside) return;
    const touch = () => onTouched(true);
    // SolidCraft keeps these events to itself, so they are caught on their way in.
    inside.addEventListener("pointerdown", touch, true);
    inside.addEventListener("keydown", touch, true);
    return () => {
      inside.removeEventListener("pointerdown", touch, true);
      inside.removeEventListener("keydown", touch, true);
    };
  }, [editing, onTouched]);

  const saving = said.kind === "saving";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b ps-4 pe-2">
        <DialogTitle className="min-w-0 truncate font-medium text-sm" title={part.path}>
          {name}
        </DialogTitle>
        <span role="status" className="min-w-0 flex-1 truncate text-muted-foreground text-xs">
          {copy ? gt`Opened to look at: this copy cannot save.` : null}
          {said.kind === "saved" ? gt`Saved` : null}
        </span>
        {editing ? (
          <Button
            size="sm"
            disabled={saving}
            onClick={() =>
              frame.current?.contentWindow?.postMessage(
                { type: "bp:solidcraft:save" },
                location.origin,
              )
            }
          >
            {saving ? <Spinner /> : null}
            {gt`Save`}
          </Button>
        ) : null}
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={gt`Close the editor`}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </header>
      <div className="relative min-h-0 flex-1 bg-background">
        {status?.installed ? (
          <>
            <Frame ref={frame} thread={thread} part={part} readOnly={copy} />
            {opened ? null : <Opening said={said} name={name} onClose={onClose} />}
          </>
        ) : (
          <Install status={status} failure={failure} onInstall={install} onRetry={retry} />
        )}
      </div>
    </div>
  );
}

function Frame({
  ref,
  thread,
  part,
  readOnly,
}: {
  readonly ref: React.RefObject<HTMLIFrameElement | null>;
  readonly thread: string;
  readonly part: CadPart;
  readonly readOnly: boolean;
}) {
  const gt = useGT();
  const light = useTheme().resolvedTheme === "light";
  // A new address would load the part again and drop the edits, so a theme change is a message.
  const [src] = useState(() => cadEditorUrl({ thread, ...part, light, readOnly }));
  useEffect(() => {
    ref.current?.contentWindow?.postMessage(
      { type: "bp:solidcraft:theme", light },
      location.origin,
    );
  }, [ref, light]);
  return (
    <iframe
      ref={ref}
      title={gt`SolidCraft`}
      src={src}
      // Same origin: the editor reads and saves the part through the hub, under its own strict CSP.
      sandbox="allow-scripts allow-same-origin allow-downloads"
      className="absolute inset-0 size-full border-0"
    />
  );
}

/** Covers the frame until the part is open in it. */
function Opening({
  said,
  name,
  onClose,
}: {
  readonly said: CadEditorEvent;
  readonly name: string;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  if (said.kind === "failed") {
    return (
      <Empty className="absolute inset-0 bg-background">
        <EmptyMedia variant="icon">
          <CircleAlertIcon />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>{gt`Could not open ${{ name }}`}</EmptyTitle>
          <EmptyDescription>{said.text}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" size="sm" onClick={onClose}>
            {gt`Close`}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  const percent = said.kind === "loading" ? said.percent : null;
  return (
    <div
      role="status"
      className="absolute inset-0 flex items-center justify-center gap-2 bg-background text-muted-foreground text-sm"
    >
      <Spinner className="size-4" />
      {percent === null
        ? gt`Opening ${{ name }}…`
        : gt`Loading the editor: ${{ percent: String(percent) }}%`}
    </div>
  );
}

const megabytes = (bytes: number) => String(Math.max(1, Math.round(bytes / 1_000_000)));

function Install({
  status,
  failure,
  onInstall,
  onRetry,
}: {
  readonly status: CadEditorStatus | null;
  readonly failure: string;
  readonly onInstall: () => void;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  if (!status) {
    if (failure === "") {
      return (
        <div className="absolute inset-0 flex items-center justify-center">
          <Spinner className="size-4 text-muted-foreground" />
        </div>
      );
    }
    return (
      <Empty className="absolute inset-0">
        <EmptyHeader>
          <EmptyTitle>{gt`Could not open the editor`}</EmptyTitle>
          <EmptyDescription>{failure}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {gt`Try again`}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  const { install, installing, size, from, folder } = status;
  const failed = failure || (install?.state === "failed" ? install.note : "");
  const total = install?.total || size;
  const done = install?.done ?? 0;
  return (
    <Empty className="absolute inset-0">
      <EmptyMedia variant="icon">
        <WrenchIcon />
      </EmptyMedia>
      <EmptyHeader>
        <EmptyTitle>{installing ? gt`Installing SolidCraft` : gt`Install SolidCraft?`}</EmptyTitle>
        <EmptyDescription>
          {installing
            ? gt`${{ step: install?.note ?? "" }}: ${{ done: megabytes(done) }} of ${{ total: megabytes(total) }} MB`
            : gt`Backplane edits mechanical parts in SolidCraft. This downloads ${{ size: megabytes(size) }} MB from ${{ from }} into ${{ folder }}.`}
        </EmptyDescription>
        {failed === "" || installing ? null : (
          <p role="alert" className="text-destructive-foreground text-sm">
            {failed}
          </p>
        )}
      </EmptyHeader>
      <EmptyContent>
        {installing ? (
          <div
            role="progressbar"
            aria-label={gt`Installing SolidCraft`}
            aria-valuenow={Math.round((done / total) * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1 w-full max-w-sm overflow-hidden rounded-full bg-input"
          >
            <div className="h-full bg-primary" style={{ width: `${(done / total) * 100}%` }} />
          </div>
        ) : (
          <Button size="sm" onClick={onInstall}>
            {gt`Install`}
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}

const INSTALL_POLL_MS = 1000;

/** Whether SolidCraft is installed on the hub's computer, read again while it installs. */
function useCadEditorStatus(hub: HubConnection) {
  const [status, setStatus] = useState<CadEditorStatus | null>(null);
  const [failure, setFailure] = useState("");
  const [tries, setTries] = useState(0);
  const installing = status?.installing === true;
  useEffect(() => {
    let live = true;
    const read = () =>
      void hub
        .call<CadEditorStatus>("solidcraft.web.status", {})
        .then((next) => {
          if (live) setStatus(next);
        })
        .catch((error: unknown) => {
          if (live) setFailure(reason(error));
        });
    if (!installing) {
      read();
      return () => {
        live = false;
      };
    }
    const timer = window.setInterval(read, INSTALL_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [hub, installing, tries]);
  const install = () => {
    setFailure("");
    hub
      .call<CadEditorStatus>("solidcraft.web.install", { consent: true })
      .then(setStatus)
      .catch((error: unknown) => setFailure(reason(error)));
  };
  const retry = () => {
    setFailure("");
    setTries((count) => count + 1);
  };
  return { status, failure, install, retry };
}
