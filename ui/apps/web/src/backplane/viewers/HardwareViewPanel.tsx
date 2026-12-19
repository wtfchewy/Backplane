import { useGT, useMessages } from "gt-react";
import {
  ChevronDownIcon,
  CircleAlertIcon,
  LayersIcon,
  LocateFixedIcon,
  MaximizeIcon,
  MessageSquareIcon,
  PencilIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ScanEyeIcon,
  SquareArrowOutUpRightIcon,
  XIcon,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { DiffPanelShell } from "~/components/DiffPanelShell";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";

import type { HubConnection } from "@t3tools/backplane/hub";
import { CadEditorDialog, type CadPart } from "./CadEditorDialog";
import type { SolidShadeMode, SolidWireMode } from "./engine/solid3d";
import { SOLID_VIEW_PRESETS } from "@t3tools/backplane/hardware/cameraViews";
import { showRefusal } from "../threads/failed";
import { HARDWARE_VIEW_META } from "./hardwareViewMeta";
import type { NoDrawing } from "@t3tools/backplane/hardware/noDrawing";
import { CommentPins, CommentsPopover, useReview, type Review } from "./ReviewComments";
import { sheetOn } from "@t3tools/backplane/hardware/sheets";
import { useLiveHub } from "./useHardwareViews";
import { VersionMenu } from "./VersionMenu";
import {
  HardwareViewer,
  type LayerState,
  type ViewerState,
} from "@t3tools/backplane/hardware/viewer";
import { PLAIN_LOOK, webEngine, type WebLook } from "./webEngine";
import { isProjectHome, type Drawing } from "@t3tools/backplane/views";

export function HardwareViewPanel(props: {
  readonly view: Drawing;
  readonly thread: string;
  readonly visible: boolean;
}) {
  const hub = useLiveHub();
  if (!hub) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner className="size-4 text-muted-foreground" />
      </div>
    );
  }
  return <ConnectedPanel key={`${props.thread}:${props.view}`} hub={hub} {...props} />;
}

interface ConnectedProps {
  readonly hub: HubConnection;
  readonly view: Drawing;
  readonly thread: string;
  readonly visible: boolean;
}

function ConnectedPanel(props: ConnectedProps) {
  const { hub, thread, view } = props;
  const [viewer, setViewer] = useState<HardwareViewer<WebLook> | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a viewer lives on one connection; a reconnect needs a new one
  useLayoutEffect(() => {
    const next = new HardwareViewer<WebLook>(hub, thread, view, PLAIN_LOOK);
    setViewer(next);
    return () => next.dispose();
  }, [hub, thread, view]);
  return viewer && <DrawingPanel {...props} viewer={viewer} />;
}

function DrawingPanel({
  hub,
  view,
  thread,
  visible,
  viewer,
}: ConnectedProps & { readonly viewer: HardwareViewer<WebLook> }) {
  const stage = useRef<HTMLDivElement>(null);
  const { theme, resolvedTheme } = useTheme();
  const state = useSyncExternalStore(viewer.subscribe, viewer.snapshot);
  const review = useReview(hub, thread);
  // A project's own page has no agent to read a comment.
  const comments = viewer.versioned && !isProjectHome(thread) ? review : null;
  const commentOn = useEffectEvent(review.commentOn);
  const commentable = comments !== null;

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    return viewer.mount((events) => webEngine(element, viewer.hub, viewer.solid, events));
  }, [viewer]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the canvas cannot read the theme's CSS colours itself
  useEffect(() => {
    if (stage.current) viewer.setTheme(resolvedTheme === "light", backgroundOf(stage.current));
  }, [viewer, theme, resolvedTheme]);
  useEffect(
    () => (commentable ? viewer.onMenu((spot) => commentOn(spot)) : undefined),
    [viewer, commentable],
  );
  useEffect(() => {
    if (!visible) return;
    void viewer.start();
    return () => viewer.stop();
  }, [viewer, visible]);

  return (
    <DiffPanelShell
      mode="embedded"
      header={<PanelHeader view={view} viewer={viewer} state={state} review={comments} />}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          ref={stage}
          tabIndex={-1}
          data-workspace-focus-default
          className={cn(
            "absolute inset-0 bg-background outline-none transition-opacity duration-150",
            state.status.kind === "ready" ? "opacity-100" : "opacity-0",
          )}
        />
        <StatusOverlay view={view} viewer={viewer} state={state} />
        <ComparedNote viewer={viewer} state={state} />
        {comments ? <CommentPins viewer={viewer} state={state} review={comments} /> : null}
        <PickedCard viewer={viewer} state={state} review={comments} />
      </div>
    </DiffPanelShell>
  );
}

/** An element's background as 0-255 RGB, whatever colour space the theme wrote it in. */
function backgroundOf(element: HTMLElement): readonly [number, number, number] {
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!pixel) return [0, 0, 0];
  pixel.fillStyle = getComputedStyle(element).backgroundColor;
  pixel.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = pixel.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

interface PartProps {
  readonly viewer: HardwareViewer<WebLook>;
  readonly state: ViewerState<WebLook>;
}

function PanelHeader({
  view,
  viewer,
  state,
  review,
}: PartProps & { readonly view: Drawing; readonly review: Review | null }) {
  const gt = useGT();
  const messages = useMessages();
  const refresh = gt`Refresh`;
  const fit = gt`Zoom to fit`;
  const picksFile = state.files.length > (view === "mech" ? 0 : 1);
  // The tab already names the view, so the pickers take the title's place.
  const picks = picksFile || state.sheets.length > 1;
  return (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {picks ? null : (
          <span className="shrink-0 px-1 font-medium text-sm">
            {messages(HARDWARE_VIEW_META[view].label)}
          </span>
        )}
        {picksFile ? <FilePicker viewer={viewer} state={state} /> : null}
        {state.sheets.length > 1 ? <SheetPicker viewer={viewer} state={state} /> : null}
        {state.sources.length > 1 ? <SourcePicker viewer={viewer} state={state} /> : null}
        {state.note ? (
          <span
            className={cn(
              "min-w-0 truncate text-xs",
              state.note.warn ? "text-warning-foreground" : "text-muted-foreground",
            )}
            title={state.note.text}
          >
            {state.note.text}
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {state.layers ? <LayersPopover viewer={viewer} layers={state.layers} /> : null}
        {review ? <CommentsPopover viewer={viewer} state={state} review={review} /> : null}
        {viewer.versioned ? (
          <VersionMenu
            hub={viewer.hub}
            thread={viewer.thread}
            label={gt`Compare with a version`}
            chosen={state.against}
            onChoose={(version) => viewer.compare(version)}
          />
        ) : null}
        {state.follow ? <FollowButton viewer={viewer} state={state} /> : null}
        {viewer.solid ? <CameraMenu viewer={viewer} state={state} /> : null}
        {viewer.editable ? <EditButton viewer={viewer} state={state} /> : null}
        {viewer.opensInEditor ? <OpenButton viewer={viewer} state={state} /> : null}
        <SharedTooltipTrigger
          label={fit}
          render={
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label={fit}
              onClick={() => viewer.fit()}
            >
              <MaximizeIcon />
            </Button>
          }
        />
        <SharedTooltipTrigger
          label={refresh}
          render={
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label={refresh}
              onClick={() => void viewer.start(true)}
            >
              <RefreshCwIcon />
            </Button>
          }
        />
      </div>
    </>
  );
}

function FilePicker({ viewer, state }: PartProps) {
  const current = state.files.find((file) => file.value === state.file);
  const groups = [...new Set(state.files.map((file) => file.group))];
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost" size="sm" className="min-w-0 shrink" />}
        disabled={state.files.length < 2}
      >
        <span className="truncate">{current?.label ?? state.file}</span>
        {state.files.length < 2 ? null : <ChevronDownIcon />}
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup value={state.file} onValueChange={(file: string) => viewer.showFile(file)}>
          {groups.map((group) => (
            <MenuGroup key={group}>
              {group ? <MenuGroupLabel>{group}</MenuGroupLabel> : null}
              {state.files
                .filter((file) => file.group === group)
                .map((file) => (
                  <MenuRadioItem
                    closeOnClick
                    key={file.value}
                    value={file.value}
                    title={file.value}
                  >
                    {file.label}
                  </MenuRadioItem>
                ))}
            </MenuGroup>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

function SheetPicker({ viewer, state }: PartProps) {
  const gt = useGT();
  const current = sheetOn(state.sheets, state.sheet);
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="min-w-0 shrink"
            aria-label={gt`Choose a sheet`}
          />
        }
      >
        <span className="truncate">{current?.name ?? state.sheet.split("/").at(-1)}</span>
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup
          value={current?.file ?? ""}
          onValueChange={(file: string) => viewer.showSheet(file)}
        >
          <MenuGroupLabel>{gt`Sheets`}</MenuGroupLabel>
          {state.sheets.map((sheet, index) => (
            // One file can be used for several sheets.
            <MenuRadioItem
              closeOnClick
              key={`${index}:${sheet.file}`}
              value={sheet.file}
              title={sheet.file}
            >
              <span style={{ paddingInlineStart: `${sheet.depth * 0.75}rem` }}>{sheet.name}</span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

const SOURCE_NAMES: Readonly<Record<string, string>> = {
  kicad: "KiCad",
  altium: "Altium",
  tscircuit: "tscircuit",
};

const sourceName = (source: string) => SOURCE_NAMES[source] ?? source;

/** A project can have both a KiCad and a tscircuit design; the choice is the project's. */
function SourcePicker({ viewer, state }: PartProps) {
  const gt = useGT();
  const choose = (source: string) => {
    viewer.setSource(source).catch(showRefusal(gt`Could not switch the design`));
  };
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost" size="sm" aria-label={gt`Choose a design source`} />}
      >
        {sourceName(state.source)}
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup value={state.source} onValueChange={choose}>
          {state.sources.map((source) => (
            <MenuRadioItem closeOnClick key={source} value={source}>
              {sourceName(source)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

function OpenButton({ viewer, state }: PartProps) {
  const gt = useGT();
  const [opening, setOpening] = useState(false);
  const program = sourceName(state.source);
  const label = gt`Open in ${{ program }}`;
  const open = () => {
    setOpening(true);
    viewer
      .openInEditor()
      .catch(showRefusal(gt`Could not open ${{ program }}`))
      .finally(() => setOpening(false));
  };
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={label}
          disabled={opening || state.status.kind !== "ready"}
          onClick={open}
        >
          {opening ? <Spinner /> : <SquareArrowOutUpRightIcon />}
        </Button>
      }
    />
  );
}

/** Opens the part in SolidCraft, and draws it again once that is closed. */
function EditButton({ viewer, state }: PartProps) {
  const gt = useGT();
  const [part, setPart] = useState<CadPart | null>(null);
  return (
    <>
      <Button
        variant="ghost-muted"
        size="sm"
        onClick={() => setPart({ path: state.file, links: state.links })}
      >
        <PencilIcon />
        {gt`Edit`}
      </Button>
      <CadEditorDialog
        hub={viewer.hub}
        thread={viewer.thread}
        part={part}
        onClose={() => {
          setPart(null);
          void viewer.start();
        }}
      />
    </>
  );
}

/** Off, following, or waiting because the person moved the view; a press then follows again. */
function FollowButton({ viewer, state }: PartProps) {
  const gt = useGT();
  const on = state.follow === "on";
  const label = on
    ? gt`Stop following the agent`
    : state.follow === "paused"
      ? gt`Follow the agent again`
      : gt`Follow the agent`;
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={label}
          aria-pressed={on}
          className={cn(on && "text-primary", state.follow === "paused" && "text-warning")}
          onClick={() => void viewer.setFollow(on ? "off" : "on")}
        >
          <LocateFixedIcon />
        </Button>
      }
    />
  );
}

/** Over a comparison: what it is against, and the way back. */
function ComparedNote({ viewer, state }: PartProps) {
  const gt = useGT();
  const { against } = state;
  if (!against) return null;
  return (
    <div className="absolute top-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-lg border bg-popover py-1 ps-3 pe-1 text-popover-foreground text-sm shadow-lg/5">
      <span className="truncate">{gt`Compared with: ${{ version: against.label }}`}</span>
      <Button
        variant="ghost-muted"
        size="icon-micro"
        aria-label={gt`Stop comparing`}
        onClick={() => viewer.compare(null)}
      >
        <XIcon />
      </Button>
    </div>
  );
}

function CameraMenu({ viewer, state }: PartProps) {
  const gt = useGT();
  const label = gt`View`;
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost-muted" size="sm" />}>
        <ScanEyeIcon />
        {label}
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>{gt`Look from`}</MenuGroupLabel>
          {SOLID_VIEW_PRESETS.filter((preset) => preset.id !== "fit").map((preset) => (
            <MenuItem key={preset.id} onClick={() => viewer.look(preset.id)}>
              {preset.label}
            </MenuItem>
          ))}
        </MenuGroup>
        <MenuSeparator />
        <MenuRadioGroup
          value={state.look.shade}
          onValueChange={(shade: SolidShadeMode) => viewer.setLook({ shade })}
        >
          <MenuGroupLabel>{gt`Material`}</MenuGroupLabel>
          <MenuRadioItem value="studio">{gt`Studio`}</MenuRadioItem>
          <MenuRadioItem value="clay">{gt`Clay`}</MenuRadioItem>
          <MenuRadioItem value="normals">{gt`Normals`}</MenuRadioItem>
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuRadioGroup
          value={state.look.wire}
          onValueChange={(wire: SolidWireMode) => viewer.setLook({ wire })}
        >
          <MenuGroupLabel>{gt`Wireframe`}</MenuGroupLabel>
          <MenuRadioItem value="off">{gt`Off`}</MenuRadioItem>
          <MenuRadioItem value="overlay">{gt`Overlay`}</MenuRadioItem>
          <MenuRadioItem value="only">{gt`Only`}</MenuRadioItem>
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

function LayersPopover({
  viewer,
  layers,
}: {
  readonly viewer: HardwareViewer<WebLook>;
  readonly layers: LayerState;
}) {
  const gt = useGT();
  const title = gt`Layers`;
  return (
    <Popover>
      <SharedTooltipTrigger
        label={title}
        render={
          <PopoverTrigger
            render={<Button variant="ghost-muted" size="icon-sm" aria-label={title} />}
          />
        }
      >
        <LayersIcon />
      </SharedTooltipTrigger>
      <PopoverPopup align="end" padding="compact" aria-label={title}>
        <div className="flex w-56 flex-col gap-2">
          {layers.mode === null ? null : (
            <div className="flex items-center justify-between gap-2">
              <ToggleGroup
                aria-label={gt`Other layers`}
                value={[String(layers.mode)]}
                onValueChange={([mode]: string[]) => {
                  if (mode !== undefined) void viewer.layerAction("mode", mode);
                }}
              >
                <ToggleGroupItem value="0">{gt`All`}</ToggleGroupItem>
                <ToggleGroupItem value="1">{gt`Dim`}</ToggleGroupItem>
                <ToggleGroupItem value="2">{gt`Only`}</ToggleGroupItem>
              </ToggleGroup>
              <Button
                variant="ghost-muted"
                size="xs"
                disabled={!layers.canReset}
                onClick={() => void viewer.layerAction("reset")}
              >
                <RotateCcwIcon />
                {gt`Reset`}
              </Button>
            </div>
          )}
          <ul className="-mx-1 flex max-h-80 flex-col overflow-y-auto">
            {layers.rows.map((row) => (
              <li
                key={row.layer}
                className={cn(
                  "flex items-center gap-2 rounded-md px-1.5 hover:bg-accent",
                  row.focused && "bg-accent",
                )}
              >
                <Checkbox
                  aria-label={row.name}
                  checked={row.on}
                  onCheckedChange={() => void viewer.layerAction("toggle", String(row.layer))}
                />
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm"
                  aria-pressed={row.focused}
                  onClick={() => void viewer.layerAction("pick", String(row.layer))}
                >
                  <span
                    aria-hidden
                    className={cn("size-2.5 shrink-0 rounded-full", !row.on && "opacity-30")}
                    style={{ backgroundColor: row.color }}
                  />
                  <span className={cn("truncate", !row.on && "text-muted-foreground")}>
                    {row.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function StatusOverlay({ view, viewer, state }: PartProps & { readonly view: Drawing }) {
  const gt = useGT();
  const { status } = state;
  if (status.kind === "ready") return null;
  if (status.kind === "loading") {
    return (
      <div
        role="status"
        className="absolute inset-0 flex items-center justify-center gap-2 text-muted-foreground text-sm"
      >
        <Spinner className="size-4" />
        {status.text || gt`Loading…`}
      </div>
    );
  }
  const failed = status.why.kind === "failed" || status.why.kind === "unread";
  const Icon = failed ? CircleAlertIcon : HARDWARE_VIEW_META[view].icon;
  return (
    <Empty size="compact" className="absolute inset-0">
      <EmptyMedia variant="icon">
        <Icon />
      </EmptyMedia>
      <NoDrawingWords why={status.why} />
      {failed ? (
        <EmptyContent>
          <Button variant="outline" size="sm" onClick={() => void viewer.start(true)}>
            {gt`Try again`}
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}

function NoDrawingWords({ why }: { readonly why: NoDrawing }) {
  const gt = useGT();
  const [title, text] = wordsOf(why, gt);
  return (
    <EmptyHeader>
      <EmptyTitle>{title}</EmptyTitle>
      {text === "" ? null : <EmptyDescription>{text}</EmptyDescription>}
    </EmptyHeader>
  );
}

function wordsOf(why: NoDrawing, gt: ReturnType<typeof useGT>): readonly [string, string] {
  switch (why.kind) {
    case "missing":
      return [gt`This file is not there`, gt`${{ name: why.file }} was moved or deleted.`];
    case "unread":
      return [gt`Could not show this view`, gt`This version of the file could not be read.`];
    case "failed":
      return [gt`Could not show this view`, why.text];
    case "none":
      if (/another machine/i.test(why.text)) return [gt`Not shown here`, why.text];
      switch (why.view) {
        case "schematic":
          return [gt`No schematic yet`, gt`Ask an agent to draw one.`];
        case "board":
          return [gt`No board yet`, gt`Ask an agent to lay one out.`];
        case "3d":
          return [gt`No 3D model yet`, gt`Ask an agent to lay out a board.`];
        case "gerbers":
          return why.text.endsWith("against.")
            ? [
                gt`No board to compare with`,
                gt`Add a board to this project to compare these Gerbers.`,
              ]
            : [gt`No Gerber files yet`, gt`Ask an agent to export fabrication files into mfg/.`];
        case "mech":
          return [
            gt`No mechanical parts yet`,
            gt`Ask an agent to model one, or add a .sc or STEP file to mech/.`,
          ];
      }
  }
}

function PickedCard({ viewer, state, review }: PartProps & { readonly review: Review | null }) {
  const gt = useGT();
  const { picked, pickedAt } = state;
  if (!picked) return null;
  return (
    <div className="absolute bottom-3 left-3 max-w-[min(20rem,calc(100%-1.5rem))] rounded-lg border bg-popover p-3 text-popover-foreground text-sm shadow-lg/5">
      <div className="flex items-center justify-between gap-3">
        <span className="truncate font-medium capitalize">{picked.title}</span>
        <Button
          variant="ghost-muted"
          size="icon-micro"
          aria-label={gt`Clear selection`}
          onClick={() => viewer.clearPick()}
        >
          <XIcon />
        </Button>
      </div>
      {picked.facts.length === 0 ? null : (
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {picked.facts.map((fact) => (
            <div key={fact.name} className="contents">
              <dt className="text-muted-foreground capitalize">{fact.name}</dt>
              <dd className="min-w-0 break-words font-mono">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {review && pickedAt && !state.against ? (
        <Button
          variant="outline"
          size="xs"
          className="mt-2"
          onClick={() => review.commentOn(pickedAt)}
        >
          <MessageSquareIcon />
          {gt`Comment`}
        </Button>
      ) : null}
    </div>
  );
}
