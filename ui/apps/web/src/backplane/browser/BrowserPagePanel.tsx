import { useGT } from "gt-react";
import { DownloadIcon, GlobeIcon, HandIcon, PlusIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";

import { PreviewChromeRow } from "~/components/preview/PreviewChromeRow";
import { subscribePreviewAction, type PreviewAction } from "~/components/preview/previewActionBus";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { cn } from "~/lib/utils";

import type { HubConnection } from "@t3tools/backplane/hub";
import { useLiveHub } from "../viewers/useHardwareViews";
import { addressOf, pageKeyOf, pagePointOf } from "./input";
import { BrowserPage, type PageState } from "./page";

/** The thread's browser page, which its agent also uses. */
export function BrowserPagePanel(props: { readonly thread: string; readonly visible: boolean }) {
  const hub = useLiveHub();
  if (!hub) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner className="size-4 text-muted-foreground" />
      </div>
    );
  }
  return <ConnectedPage key={props.thread} hub={hub} {...props} />;
}

function ConnectedPage({
  hub,
  thread,
  visible,
}: {
  readonly hub: HubConnection;
  readonly thread: string;
  readonly visible: boolean;
}) {
  const gt = useGT();
  const [page, setPage] = useState(() => new BrowserPage(hub, thread));
  const address = useRef<HTMLInputElement>(null);
  const state = useSyncExternalStore(page.subscribe, page.snapshot);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a page watch lives on one connection; a reconnect needs a new one
  useEffect(() => {
    const next = new BrowserPage(hub, thread);
    setPage(next);
    return () => next.dispose();
  }, [hub, thread]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the hub draws the page only while someone looks at it
  useEffect(() => (visible ? page.show() : undefined), [page, visible]);

  const view = useOwnerWindow();
  const onAction = useEffectEvent((action: PreviewAction) => {
    if (action === "focus-url") address.current?.focus();
    if (state.picture === null) return;
    if (action === "refresh") page.go("reload");
    if (action === "back" || action === "forward") page.go(action);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hears the browser shortcuts while the page is shown
  useEffect(
    () => (visible ? subscribePreviewAction((action) => onAction(action), view) : undefined),
    [visible, view],
  );

  const newTab = gt`New tab`;
  const blank = state.picture === null && state.tabs.length === 0;
  const openTab = () => {
    void page.newTab().then(() => address.current?.focus());
  };
  return (
    <div data-preview-view className="flex min-h-0 flex-1 flex-col">
      <PreviewChromeRow
        url={state.url === "about:blank" ? "" : state.url}
        loading={state.loading}
        canGoBack={!blank}
        canGoForward={!blank}
        refreshDisabled={blank || state.loading}
        urlInputRef={address}
        onBack={() => page.go("back")}
        onForward={() => page.go("forward")}
        onRefresh={() => page.go("reload")}
        onStopLoading={() => undefined}
        onSubmit={(typed) => void page.navigate(addressOf(typed))}
        onOpenInBrowser={
          /^https?:/iu.test(state.url)
            ? () => window.open(state.url, "_blank", "noopener,noreferrer")
            : undefined
        }
        trailingActions={
          <>
            <SharedTooltipTrigger
              label={newTab}
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={newTab}
                  onClick={openTab}
                >
                  <PlusIcon />
                </Button>
              }
            />
            {blank ? null : <DriverButton page={page} driving={state.driving} />}
          </>
        }
      />
      {state.tabs.length > 1 ? <PageTabs page={page} state={state} /> : null}
      <Notices page={page} state={state} />
      <PagePicture page={page} state={state} />
    </div>
  );
}

function DriverButton({
  page,
  driving,
}: {
  readonly page: BrowserPage;
  readonly driving: boolean;
}) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      label={
        driving
          ? gt`You control this page. Hand it back to the agent.`
          : gt`The agent controls this page. Take over to click and type.`
      }
      render={
        <Button
          type="button"
          variant={driving ? "secondary" : "outline"}
          size="xs"
          onClick={() => void (driving ? page.handBack() : page.takeOver())}
        >
          <HandIcon />
          {driving ? gt`Hand back` : gt`Take over`}
        </Button>
      }
    />
  );
}

function PageTabs({ page, state }: { readonly page: BrowserPage; readonly state: PageState }) {
  const gt = useGT();
  return (
    <div
      role="tablist"
      aria-label={gt`Browser tabs`}
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/60 px-2 py-1"
    >
      {state.tabs.map((tab) => {
        const title = tab.title || tab.url.replace(/^about:blank$/u, "") || gt`New tab`;
        return (
          <div
            key={tab.id}
            className={cn(
              "flex h-6 min-w-0 max-w-44 items-center rounded-md pr-0.5 text-xs hover:bg-accent",
              tab.active ? "bg-accent text-foreground" : "text-muted-foreground",
            )}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab.active}
              title={title}
              className="min-w-0 truncate py-1 pl-2"
              onClick={() => page.tab({ selectId: tab.id })}
            >
              {title}
            </button>
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-micro"
              aria-label={gt`Close ${{ title }}`}
              onClick={() => page.tab({ closeId: tab.id })}
            >
              <XIcon />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function Notices({ page, state }: { readonly page: BrowserPage; readonly state: PageState }) {
  const gt = useGT();
  const dismiss = gt`Dismiss`;
  const { download, error } = state;
  return (
    <>
      {error === null ? null : (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-1.5 text-destructive text-xs"
        >
          <span className="min-w-0 flex-1">{error}</span>
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={dismiss}
            onClick={() => page.clearError()}
          >
            <XIcon />
          </Button>
        </div>
      )}
      {download === null ? null : (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-1.5 text-xs"
        >
          <span className="min-w-0 flex-1 truncate">
            {download.url === null
              ? gt`${{ name: download.name }} could not be downloaded`
              : download.name}
          </span>
          {download.url === null ? null : (
            <Button
              variant="outline"
              size="xs"
              render={<a href={download.url} download={download.name} />}
              onClick={() => page.clearDownload()}
            >
              <DownloadIcon />
              {gt`Save`}
            </Button>
          )}
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={dismiss}
            onClick={() => page.clearDownload()}
          >
            <XIcon />
          </Button>
        </div>
      )}
    </>
  );
}

function PagePicture({ page, state }: { readonly page: BrowserPage; readonly state: PageState }) {
  const gt = useGT();
  const stage = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const keyboard = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the page on the hub's machine takes the size of this pane
  useEffect(() => {
    if (!stage.current) return;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      clearTimeout(settle);
      settle = setTimeout(() => page.resize(width, height), 300);
    });
    observer.observe(stage.current);
    return () => {
      clearTimeout(settle);
      observer.disconnect();
    };
  }, [page]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- React's wheel listener is passive and cannot stop the panel scrolling
  useEffect(() => {
    const element = keyboard.current;
    if (!element || !state.driving) return;
    let dx = 0;
    let dy = 0;
    let frame = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      dx += event.deltaX;
      dy += event.deltaY;
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        page.scroll(Math.round(dx), Math.round(dy));
        dx = dy = frame = 0;
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame);
    };
  }, [page, state.driving]);

  const sendTyped = (field: HTMLTextAreaElement) => {
    if (composing.current || field.value === "") return;
    page.type(field.value);
    field.value = "";
  };
  return (
    <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden bg-background">
      {state.picture === null ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GlobeIcon />
            </EmptyMedia>
            <EmptyTitle>{gt`No page yet`}</EmptyTitle>
            <EmptyDescription>
              {gt`Type an address above. The agent opens pages here too.`}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <img
            ref={picture}
            src={state.picture}
            alt={gt`The browser page`}
            draggable={false}
            className="absolute inset-0 size-full select-none object-contain object-top"
          />
          {/* An invisible text field over the picture, so typing, pasting and input methods work. */}
          <textarea
            ref={keyboard}
            aria-label={gt`Type on the page`}
            readOnly={!state.driving}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="absolute inset-0 size-full cursor-default resize-none overflow-hidden text-transparent caret-transparent opacity-0 outline-none"
            onClick={(event) => {
              const image = picture.current;
              if (!state.driving || !image) return;
              const { left, top, width, height } = image.getBoundingClientRect();
              const point = pagePointOf(event.clientX, event.clientY, {
                left,
                top,
                width,
                height,
                pictureWidth: image.naturalWidth,
                pictureHeight: image.naturalHeight,
              });
              if (point) page.click(point);
            }}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={(event) => {
              composing.current = false;
              sendTyped(event.currentTarget);
            }}
            onInput={(event) => sendTyped(event.currentTarget)}
            onCopy={(event) => {
              if (!state.driving) return;
              event.preventDefault();
              void copySelection(page, "copy");
            }}
            onCut={(event) => {
              if (!state.driving) return;
              event.preventDefault();
              void copySelection(page, "cut");
            }}
            onKeyDown={(event) => {
              if (!state.driving || event.nativeEvent.isComposing) return;
              const key = pageKeyOf(event);
              if (key === null) return;
              event.preventDefault();
              event.stopPropagation();
              page.press(key);
            }}
          />
        </>
      )}
    </div>
  );
}

async function copySelection(page: BrowserPage, op: "copy" | "cut"): Promise<void> {
  const text = await page.selection(op);
  if (text !== null) await writeTextToClipboard(text).catch(() => undefined);
}
