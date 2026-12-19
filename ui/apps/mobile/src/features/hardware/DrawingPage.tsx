/** A drawing of a thread's project: the board, the schematic, a 3D model or the Gerbers. */
import { pinsOn } from "@t3tools/backplane/hardware/comments";
import { sheetOn } from "@t3tools/backplane/hardware/sheets";
import { HardwareViewer, type ViewerState } from "@t3tools/backplane/hardware/viewer";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { isProjectHome, type Drawing } from "@t3tools/backplane/views";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Pressable, ScrollView, View } from "react-native";

import type { AppBarMenuItem } from "../../components/ui/AppBar.types";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { Chip } from "../../components/ui/Chip";
import * as Dialog from "../../components/ui/Dialog";
import { EmptyState } from "../../components/ui/EmptyState";
import { GlassSurface } from "../../components/ui/GlassSurface";
import { IconButton } from "../../components/ui/IconButton";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useContentBottomInset, useContentTopInset } from "../../components/ui/useBarInset";
import { useShownHere } from "../../native/useShownHere";
import { Beside, useBeside } from "./Beside";
import { CommentsPane } from "./CommentsPane";
import { DrawingStage } from "./DrawingStage";
import { HardwareBar, type HardwarePageProps } from "./HardwareBar";
import type { DrawingPin } from "./nativeDrawing";
import { noDrawingWords } from "./noDrawingWords";
import { ChoicePane, LayersPane, LookPane, type ChoiceGroup } from "./panes";
import { PLAIN_LOOK, type PhoneLook, type SolidBody } from "./phoneEngine";
import { useReview, type Review } from "./useReview";
import { VersionsPane } from "./VersionsPane";

type PaneKey = "layers" | "look" | "files" | "sheets" | "comments" | "versions";
type State = ViewerState<PhoneLook>;

/** The row of chips under the bar, with the space round it. */
const CHIPS_HEIGHT = 48;

const NO_BODIES: ReadonlyArray<SolidBody> = [];

const SOURCE_NAMES: Readonly<Record<string, string>> = {
  kicad: "KiCad",
  altium: "Altium",
  tscircuit: "tscircuit",
};
const sourceName = (source: string) => SOURCE_NAMES[source] ?? source;

interface DrawingPageProps extends HardwarePageProps {
  readonly view: Drawing;
  readonly environmentId: EnvironmentId;
  readonly hub: HubConnection;
  readonly thread: string;
}

export function DrawingPage(props: DrawingPageProps) {
  const { hub, thread, view } = props;
  const [viewer, setViewer] = useState<HardwareViewer<PhoneLook> | null>(null);
  // Before the first paint, so the page never shows without its bar.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a viewer lives on one connection; a reconnect needs a new one
  useLayoutEffect(() => {
    const next = new HardwareViewer<PhoneLook>(hub, thread, view, PLAIN_LOOK);
    setViewer(next);
    return () => next.dispose();
  }, [hub, thread, view]);
  return viewer && <DrawingContent {...props} viewer={viewer} />;
}

function DrawingContent(props: DrawingPageProps & { readonly viewer: HardwareViewer<PhoneLook> }) {
  const gt = useGT();
  const { hub, thread, view, views, onView, viewer } = props;
  const state = useSyncExternalStore(viewer.subscribe, viewer.snapshot);
  const review = useReview(props.environmentId, hub, thread);
  const [model, setModel] = useState({ file: "", bodies: NO_BODIES });
  const [noGraphics, setNoGraphics] = useState(false);
  const visible = useShownHere();
  const topInset = useContentTopInset();
  const bottomInset = useContentBottomInset();
  // A project's own page has no agent to read a comment.
  const commentable = viewer.versioned && !isProjectHome(thread);

  const panes: ReadonlyArray<{ readonly key: PaneKey; readonly render: () => ReactNode }> = [
    ...(viewer.solid
      ? [
          {
            key: "look" as const,
            render: () => (
              <LookPane
                look={state.look}
                bodies={model.bodies}
                onLook={(change) => viewer.setLook(change)}
                onLookFrom={(from) => viewer.look(from)}
              />
            ),
          },
        ]
      : []),
    ...(state.layers
      ? [
          {
            key: "layers" as const,
            render: () =>
              state.layers ? (
                <LayersPane
                  layers={state.layers}
                  act={(action, value) => void viewer.layerAction(action, value)}
                />
              ) : null,
          },
        ]
      : []),
    ...(state.files.length > 1
      ? [
          {
            key: "files" as const,
            render: () => (
              <ChoicePane
                title={view === "mech" ? gt`Parts` : gt`Files`}
                groups={fileGroups(state, (file) => viewer.showFile(file))}
              />
            ),
          },
        ]
      : []),
    ...(state.sheets.length > 1
      ? [
          {
            key: "sheets" as const,
            render: () => (
              <ChoicePane
                title={gt`Sheets`}
                groups={sheetGroups(state, (file) => viewer.showSheet(file))}
              />
            ),
          },
        ]
      : []),
    ...(commentable
      ? [
          {
            key: "comments" as const,
            render: () => (
              <CommentsPane
                review={review}
                design={state.design}
                pins={state.against ? [] : pinsOn(review.threads, state.design)}
                onLook={({ x, y }) => viewer.lookAt({ x, y })}
              />
            ),
          },
        ]
      : []),
    ...(viewer.versioned
      ? [
          {
            key: "versions" as const,
            render: () => (
              <VersionsPane
                hub={viewer.hub}
                thread={thread}
                title={gt`Compare with`}
                chosen={state.against}
                onChoose={(version) => viewer.compare(version)}
              />
            ),
          },
        ]
      : []),
  ];
  const { active, beside, openPane } = useDrawingPanes(
    panes.map(({ key }) => key),
    state.status.kind === "loading",
  );

  const commentAt = useEffectEvent((spot: Parameters<Review["commentOn"]>[0]) => {
    review.commentOn(spot);
    openPane("comments", true);
  });
  useEffect(
    () => (commentable ? viewer.onMenu((spot) => commentAt(spot)) : undefined),
    [viewer, commentable],
  );

  // The drawer has the room the tools would stand in.
  const drawer = beside.inDrawer && beside.showing;
  const has = (key: PaneKey) => panes.some((pane) => pane.key === key);
  const tools = (
    [
      ["layers", gt`Layers`, "square.3.layers.3d"],
      ["look", gt({ context: "how a 3D model is drawn" })`View`, "cube.transparent"],
      ["comments", gt`Comments`, "text.bubble"],
    ] as const
  ).filter(([key]) => has(key));
  const more: ReadonlyArray<AppBarMenuItem> = [
    {
      id: "refresh",
      title: gt`Refresh`,
      icon: "arrow.clockwise",
      onPress: () => void viewer.start(true),
    },
    ...(has("versions")
      ? [
          {
            id: "compare",
            title: gt`Compare with a version`,
            icon: "clock.arrow.circlepath",
            onPress: () => openPane("versions"),
          },
        ]
      : []),
    ...(state.sources.length > 1
      ? [
          {
            id: "source",
            title: gt`Design source`,
            items: state.sources.map((source) => ({
              id: `source:${source}`,
              title: sourceName(source),
              selected: source === state.source,
              onPress: () =>
                void viewer
                  .setSource(source)
                  .catch((error: unknown) =>
                    Dialog.alert(gt`Could not switch the design`, reason(error)),
                  ),
            })),
          },
        ]
      : []),
  ];
  return (
    <>
      <HardwareBar
        environmentId={props.environmentId}
        thread={thread}
        view={view}
        views={views}
        onView={onView}
        menus={[{ title: gt`More`, icon: "ellipsis", separateBackground: false, items: more }]}
      />
      <ScreenContent surface="screen">
        <View className="flex-1 bg-screen">
          <View className="min-h-0 flex-1 overflow-hidden">
            <DrawingStage
              viewer={viewer}
              visible={visible}
              shown={state.status.kind === "ready"}
              covered={[topInset + CHIPS_HEIGHT, drawer ? 0 : bottomInset]}
              pins={pinsFor(review, state, commentable, gt)}
              onPin={(id) => {
                review.show(id);
                openPane("comments", true);
              }}
              onBodies={(bodies) => {
                // The bodies are numbered anew in every model.
                if (state.file !== model.file && state.look.hidden.length > 0) {
                  viewer.setLook({ hidden: [] });
                }
                setModel({ file: state.file, bodies });
              }}
              onNoGraphics={() => setNoGraphics(true)}
            />
            <StageStatus
              state={state}
              noGraphics={noGraphics}
              onRetry={() => void viewer.start(true)}
            />
            <StageChips
              top={topInset}
              view={view}
              viewer={viewer}
              state={state}
              onPane={openPane}
            />
            <View
              pointerEvents="box-none"
              className="absolute inset-x-3 gap-2"
              style={{ bottom: drawer ? 12 : bottomInset + 12 }}
            >
              {drawer ? null : (
                <GlassSurface className="self-end" style={{ borderRadius: 22 }}>
                  {tools.map(([key, label, icon]) => (
                    <ToolButton
                      key={key}
                      label={label}
                      icon={icon}
                      selected={beside.showing && key === active}
                      onPress={() => openPane(key)}
                    />
                  ))}
                  <ToolButton
                    label={gt`Zoom to fit`}
                    icon="viewfinder"
                    disabled={state.status.kind !== "ready"}
                    onPress={() => viewer.fit()}
                  />
                </GlassSurface>
              )}
              <PickedCard
                state={state}
                onClear={() => viewer.clearPick()}
                {...(commentable && state.pickedAt && !state.against
                  ? { onComment: () => commentAtPick(review, state, openPane) }
                  : {})}
              />
            </View>
          </View>
        </View>
      </ScreenContent>
      {active === undefined ? null : <Beside controls={beside} content={{ active, panes }} />}
    </>
  );
}

function commentAtPick(
  review: Review,
  state: State,
  openPane: (key: PaneKey, keep?: boolean) => void,
) {
  review.commentOn(state.pickedAt);
  openPane("comments", true);
}

function pinsFor(
  review: Review,
  state: State,
  commentable: boolean,
  gt: ReturnType<typeof useGT>,
): ReadonlyArray<DrawingPin> {
  if (!commentable || state.against) return [];
  const { spot } = review;
  return [
    ...pinsOn(review.threads, state.design).map(({ id, x, y, text }, index) => ({
      id,
      x,
      y,
      text: String(index + 1),
      label: gt`Comment ${{ number: index + 1 }}: ${{ text }}`,
      draft: false,
    })),
    ...(spot
      ? [{ id: "", x: spot.x, y: spot.y, text: "", label: gt`New comment`, draft: true }]
      : []),
  ];
}

function useDrawingPanes(keys: ReadonlyArray<PaneKey>, loading: boolean) {
  const beside = useBeside();
  const [chosen, setChosen] = useState<PaneKey | null>(null);
  // The layers come with the drawing: until then the column would open on a pane nobody chose.
  const first = chosen === null && loading ? undefined : keys[0];
  const active = chosen !== null && keys.includes(chosen) ? chosen : first;
  return {
    active,
    beside,
    /** Asked for a pane the column already shows, it closes the column unless told to `keep` it. */
    openPane: (key: PaneKey, keep = false) => {
      if (beside.showing && key === active) {
        if (!keep) beside.hide();
        return;
      }
      setChosen(key);
      beside.show();
    },
  };
}

function fileGroups(state: State, show: (file: string) => void): ReadonlyArray<ChoiceGroup> {
  return [...new Set(state.files.map(({ group }) => group))].map((group) => ({
    title: group,
    choices: state.files
      .filter((file) => file.group === group)
      .map((file) => ({
        key: file.value,
        label: file.label,
        selected: file.value === state.file,
        onPress: () => show(file.value),
      })),
  }));
}

function sheetGroups(state: State, show: (file: string) => void): ReadonlyArray<ChoiceGroup> {
  const current = sheetOn(state.sheets, state.sheet);
  return [
    {
      title: "",
      // One file can be used for several sheets.
      choices: state.sheets.map((sheet, index) => ({
        key: `${index}:${sheet.file}`,
        label: sheet.name,
        depth: sheet.depth,
        selected: sheet.file === current?.file,
        onPress: () => show(sheet.file),
      })),
    },
  ];
}

function StageStatus(props: {
  readonly state: State;
  readonly noGraphics: boolean;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  const { status } = props.state;
  if (!props.noGraphics && status.kind === "ready") return null;
  if (!props.noGraphics && status.kind === "loading") {
    return (
      <View
        accessibilityRole="progressbar"
        className="absolute inset-0 items-center justify-center gap-3"
      >
        <AppActivityIndicator />
        <Text textRole="footnote" className="text-foreground-muted">
          {status.text || gt`Loading…`}
        </Text>
      </View>
    );
  }
  const words =
    !props.noGraphics && status.kind === "nothing"
      ? noDrawingWords(status.why, gt)
      : {
          title: gt`Could not show this view`,
          detail: gt`This device has no Metal graphics.`,
          failed: false,
        };
  return (
    <View className="absolute inset-0 items-center justify-center">
      <EmptyState
        variant="plain"
        title={words.title}
        detail={words.detail}
        {...(words.failed ? { actionLabel: gt`Try again`, onAction: props.onRetry } : {})}
      />
    </View>
  );
}

/** What is on show and whether it follows the agent, over the drawing's top edge. */
function StageChips(props: {
  readonly top: number;
  readonly view: Drawing;
  readonly viewer: HardwareViewer<PhoneLook>;
  readonly state: State;
  readonly onPane: (key: PaneKey) => void;
}) {
  const gt = useGT();
  const { view, viewer, state, onPane } = props;
  const file = state.files.find(({ value }) => value === state.file);
  const sheet = sheetOn(state.sheets, state.sheet);
  const following = state.follow === "on";
  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 gap-2"
      style={{ top: props.top + 8 }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2 px-3"
        className="grow-0"
      >
        {state.files.length > 1 ? (
          <Chip
            glass
            overContent
            label={file?.label ?? state.file}
            accessibilityLabel={gt`Choose a file`}
            trailingIcon="chevron.down"
            onPress={() => onPane("files")}
          />
        ) : view === "mech" && file ? (
          <Chip glass overContent label={file.label} />
        ) : null}
        {state.sheets.length > 1 ? (
          <Chip
            glass
            overContent
            label={sheet?.name ?? state.sheet.split("/").at(-1) ?? ""}
            accessibilityLabel={gt`Choose a sheet`}
            trailingIcon="chevron.down"
            onPress={() => onPane("sheets")}
          />
        ) : null}
        {state.follow ? (
          <Chip
            glass
            overContent
            selected={following}
            icon="location"
            label={
              following
                ? gt`Following the agent`
                : state.follow === "paused"
                  ? gt`Follow the agent again`
                  : gt`Follow the agent`
            }
            onPress={() => void viewer.setFollow(following ? "off" : "on")}
          />
        ) : null}
        {state.against ? (
          <Chip
            glass
            overContent
            label={gt`Compared with: ${{ version: state.against.label }}`}
            accessibilityLabel={gt`Stop comparing`}
            trailingIcon="xmark"
            onPress={() => viewer.compare(null)}
          />
        ) : null}
      </ScrollView>
      {state.note ? (
        <Text
          textRole="footnote"
          numberOfLines={2}
          className={
            state.note.warn ? "px-4 text-warning-foreground" : "px-4 text-foreground-muted"
          }
        >
          {state.note.text}
        </Text>
      ) : null}
    </View>
  );
}

function ToolButton(props: {
  readonly label: string;
  readonly icon: AppSymbolName;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  const { label, icon, selected = false, disabled = false } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={props.onPress}
      className="size-11 items-center justify-center"
    >
      <SymbolView
        name={icon}
        size={20}
        tintColorClassName={
          disabled ? "accent-icon-subtle" : selected ? "accent-primary" : "accent-foreground"
        }
      />
    </Pressable>
  );
}

function PickedCard(props: {
  readonly state: State;
  readonly onClear: () => void;
  readonly onComment?: () => void;
}) {
  const gt = useGT();
  const { picked } = props.state;
  if (!picked) return null;
  return (
    <View pointerEvents="box-none" className="items-start">
      <GlassSurface className="w-full max-w-[360px]">
        <View className="gap-2 pb-3 pl-4 pr-1 pt-1">
          <View className="flex-row items-center gap-2">
            <Text
              textRole="body"
              numberOfLines={1}
              className="min-w-0 flex-1 font-t3-medium capitalize"
            >
              {picked.title}
            </Text>
            <IconButton
              accessibilityLabel={gt`Clear selection`}
              icon="xmark"
              onPress={props.onClear}
            />
          </View>
          {picked.facts.length === 0 ? null : (
            <ScrollView className="max-h-40 grow-0 pr-3" contentContainerClassName="gap-1">
              {picked.facts.map((fact) => (
                <View key={fact.name} className="flex-row gap-3">
                  <Text
                    textRole="footnote"
                    className="w-24 shrink-0 capitalize text-foreground-muted"
                  >
                    {fact.name}
                  </Text>
                  <Text textRole="footnote" selectable className="min-w-0 flex-1 font-mono">
                    {fact.value}
                  </Text>
                </View>
              ))}
            </ScrollView>
          )}
          {props.onComment ? (
            <Button
              size="compact"
              icon="text.bubble"
              label={gt({ context: "verb, writes a comment about a place on a drawing" })`Comment`}
              onPress={props.onComment}
            />
          ) : null}
        </View>
      </GlassSurface>
    </View>
  );
}
