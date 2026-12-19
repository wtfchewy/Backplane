/** What stands beside a drawing: in the inspector's column where there is one, in a sheet elsewhere. */
import { SOLID_VIEW_PRESETS, type SolidViewName } from "@t3tools/backplane/hardware/cameraViews";
import type { LayerState } from "@t3tools/backplane/hardware/viewer";
import { msg, useGT, useMessages, type Msg } from "gt-react-native";
import { use, type ReactNode } from "react";
import { View } from "react-native";

import { AppBar } from "../../components/ui/AppBar";
import type { AppBarProps } from "../../components/ui/AppBar.types";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { Chip } from "../../components/ui/Chip";
import { IconButton } from "../../components/ui/IconButton";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ListSection } from "../../components/ui/ListSection";
import { ListToggleRow } from "../../components/ui/ListToggleRow";
import { RowPressable } from "../../components/ui/RowPressable";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { SheetPane } from "../../components/ui/SheetPane";
import { ThemedSwitch } from "../../components/ui/ThemedSwitch";
import { cn } from "../../lib/cn";
import { DrawerCloseContext } from "./Beside";
import { InspectorSheetContext } from "../layout/workspace-inspector-sheet";
import { SHADINGS, type PhoneLook, type Shading, type SolidBody } from "./phoneEngine";

export function SidePane(
  props: Pick<AppBarProps, "title" | "subtitle" | "actions"> & { readonly children: ReactNode },
) {
  const { children, ...bar } = props;
  const closeDrawer = use(DrawerCloseContext);
  return (
    <SheetPane>
      {closeDrawer ? (
        <DrawerBar {...bar} onClose={closeDrawer} />
      ) : (
        <AppBar {...bar} hideBottomBorder />
      )}
      <ScreenContent insetHorizontal>
        <ScreenScrollView
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-5 px-4 pb-8 pt-3"
        >
          {children}
        </ScreenScrollView>
      </ScreenContent>
    </SheetPane>
  );
}

function DrawerBar(
  props: Pick<AppBarProps, "title" | "actions"> & { readonly onClose: () => void },
) {
  const gt = useGT();
  return (
    <View className="flex-row items-center gap-1 pb-1 pl-5 pr-2 pt-2">
      <Text
        textRole="headline"
        accessibilityRole="header"
        numberOfLines={1}
        className="min-w-0 flex-1"
      >
        {props.title}
      </Text>
      {props.actions?.map((action) => (
        <IconButton
          key={action.accessibilityLabel}
          accessibilityLabel={action.accessibilityLabel}
          icon={action.icon}
          onPress={action.onPress}
        />
      ))}
      <IconButton accessibilityLabel={gt`Close`} icon="xmark" onPress={props.onClose} />
    </View>
  );
}

function Swatch(props: { readonly color: string; readonly dim: boolean }) {
  return (
    <View
      className={cn("size-3 rounded-full", props.dim && "opacity-30")}
      style={{ backgroundColor: props.color }}
    />
  );
}

export function LayersPane(props: {
  readonly layers: LayerState;
  readonly act: (action: "mode" | "toggle" | "pick" | "reset", value?: string) => void;
}) {
  const gt = useGT();
  const { layers, act } = props;
  return (
    <SidePane
      title={gt`Layers`}
      actions={
        layers.canReset
          ? [
              {
                accessibilityLabel: gt`Reset layers`,
                icon: "arrow.counterclockwise",
                onPress: () => act("reset"),
              },
            ]
          : undefined
      }
    >
      {layers.mode === null ? null : (
        <SegmentedControl
          role="button"
          options={[
            { value: 0, label: gt`All`, accessibilityLabel: gt`Show the other layers` },
            { value: 1, label: gt`Dim`, accessibilityLabel: gt`Dim the other layers` },
            { value: 2, label: gt`Only`, accessibilityLabel: gt`Hide the other layers` },
          ]}
          selected={layers.mode}
          onSelect={(mode) => act("mode", String(mode))}
        />
      )}
      <ListSection>
        {layers.rows.map((row, index) => (
          <RowPressable
            key={row.layer}
            accessibilityRole="button"
            accessibilityLabel={row.name}
            accessibilityState={{ selected: row.focused }}
            onPress={() => act("pick", String(row.layer))}
            className={cn(
              row.focused ? "bg-subtle-strong" : "bg-grouped-card",
              index > 0 && "border-t border-border-subtle",
            )}
          >
            <ListRowLayout
              leading={<Swatch color={row.color} dim={!row.on} />}
              label={row.name}
              accessory={
                <ThemedSwitch
                  accessibilityLabel={gt`Show ${{ layer: row.name }}`}
                  value={row.on}
                  onValueChange={() => act("toggle", String(row.layer))}
                />
              }
            />
          </RowPressable>
        ))}
      </ListSection>
    </SidePane>
  );
}

export interface Choice {
  readonly key: string;
  readonly label: string;
  readonly note?: string;
  readonly depth?: number;
  readonly selected: boolean;
  readonly onPress: () => void;
}

export interface ChoiceGroup {
  readonly title: string;
  readonly choices: ReadonlyArray<Choice>;
}

/** Picks one thing, and gives the drawing back the screen where the list covers it. */
export function ChoicePane(props: {
  readonly title: string;
  readonly groups: ReadonlyArray<ChoiceGroup>;
  readonly empty?: string;
}) {
  const close = use(InspectorSheetContext);
  const groups = props.groups.filter(({ choices }) => choices.length > 0);
  return (
    <SidePane title={props.title}>
      {groups.map((group) => (
        <ListSection key={group.title} {...(group.title ? { title: group.title } : {})}>
          {group.choices.map((choice, index) => (
            <View
              key={choice.key}
              className={cn("bg-grouped-card", index > 0 && "border-t border-border-subtle")}
              style={{ paddingLeft: (choice.depth ?? 0) * 16 }}
            >
              <ListChoiceRow
                label={choice.label}
                {...(choice.note ? { description: choice.note } : {})}
                selected={choice.selected}
                onPress={() => {
                  choice.onPress();
                  close?.();
                }}
              />
            </View>
          ))}
        </ListSection>
      ))}
      {groups.length === 0 && props.empty ? (
        <Text textRole="footnote" className="px-2 text-foreground-muted">
          {props.empty}
        </Text>
      ) : null}
    </SidePane>
  );
}

const SHADING_NAMES: Record<Shading, string> = {
  shaded: msg("Shaded"),
  edges: msg("Edges"),
  xray: msg("X-ray"),
  wire: msg("Wire"),
};

const VIEW_NAMES: Record<SolidViewName, string | Msg> = {
  fit: msg("Fit"),
  iso: msg("Iso"),
  top: msg("Top"),
  bottom: msg("Bottom"),
  front: msg("Front"),
  right: msg("Right"),
  back: msg({ context: "the back side of a 3D model" })`Back`,
  left: msg("Left"),
};

export function LookPane(props: {
  readonly look: PhoneLook;
  readonly bodies: ReadonlyArray<SolidBody>;
  readonly onLook: (change: Partial<PhoneLook>) => void;
  readonly onLookFrom: (view: SolidViewName) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const close = use(InspectorSheetContext);
  const { look, bodies } = props;
  return (
    <SidePane title={gt`View`}>
      <View className="gap-2">
        <Text textRole="footnote" className="px-2 font-t3-medium text-foreground-muted">
          {gt`Look from`}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {SOLID_VIEW_PRESETS.filter(({ id }) => id !== "fit").map(({ id }) => (
            <Chip
              key={id}
              label={messages(VIEW_NAMES[id])}
              onPress={() => {
                props.onLookFrom(id);
                close?.();
              }}
            />
          ))}
        </View>
      </View>
      <View className="gap-2">
        <Text textRole="footnote" className="px-2 font-t3-medium text-foreground-muted">
          {gt`Draw it`}
        </Text>
        <SegmentedControl
          role="button"
          options={SHADINGS.map((value) => ({ value, label: messages(SHADING_NAMES[value]) }))}
          selected={look.shading}
          onSelect={(shading) => props.onLook({ shading })}
        />
      </View>
      <ListSection>
        <ListToggleRow
          label={gt`No perspective`}
          description={gt`Parallel edges stay parallel.`}
          value={look.ortho}
          onValueChange={(ortho) => props.onLook({ ortho })}
        />
      </ListSection>
      {bodies.length > 1 ? (
        <ListSection
          title={gt`Bodies`}
          trailing={
            look.hidden.length > 0 ? (
              <Button
                tone="text"
                size="compact"
                label={gt`Show all`}
                onPress={() => props.onLook({ hidden: [] })}
              />
            ) : null
          }
        >
          {bodies.map((body, index) => {
            const hidden = look.hidden.includes(body.id);
            const name = body.rest ? gt`Small bodies` : gt`Body ${{ number: index + 1 }}`;
            return (
              <View
                key={body.id}
                className={index > 0 ? "border-t border-border-subtle" : undefined}
              >
                <ListRowLayout
                  leading={
                    <Swatch color={`#${body.color.toString(16).padStart(6, "0")}`} dim={hidden} />
                  }
                  label={name}
                  accessory={
                    <ThemedSwitch
                      accessibilityLabel={gt`Show ${{ name }}`}
                      value={!hidden}
                      onValueChange={(show) =>
                        props.onLook({
                          hidden: show
                            ? look.hidden.filter((id) => id !== body.id)
                            : [...look.hidden, body.id],
                        })
                      }
                    />
                  }
                />
              </View>
            );
          })}
        </ListSection>
      ) : null}
    </SidePane>
  );
}
