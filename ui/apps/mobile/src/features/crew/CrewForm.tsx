/** The sheet every crew form is in, and its fields. */
import { useNavigation } from "@react-navigation/native";
import { currentCrew, whenListed, type Crew } from "@t3tools/backplane/crew";
import { reason } from "@t3tools/backplane/rpc";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState, type ComponentProps, type ReactNode } from "react";
import { View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { ErrorBanner } from "../../components/ui/ErrorBanner";
import { FitSheet } from "../../components/ui/FitSheet";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ListSection } from "../../components/ui/ListSection";
import { Menu } from "../../components/ui/Menu";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import type { HubChoice } from "./useCrew";

/** `submit` answers true once the sheet is gone, because what it made has opened over it. */
export function CrewForm(props: {
  readonly title: string;
  readonly description: string;
  readonly submitLabel: string;
  readonly canSubmit: boolean;
  readonly submit: () => Promise<unknown>;
  readonly children: ReactNode;
}) {
  const navigation = useNavigation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    if (busy || !props.canSubmit) return;
    setBusy(true);
    setProblem(null);
    try {
      if ((await props.submit()) !== true) navigation.goBack();
    } catch (error) {
      setProblem(reason(error));
      setBusy(false);
    }
  };
  return (
    <FitSheet
      header={
        <SheetHeader
          title={props.title}
          onCancel={() => navigation.goBack()}
          dismissDisabled={busy}
          confirm={{
            label: props.submitLabel,
            disabled: !props.canSubmit,
            loading: busy,
            onPress: () => void submit(),
          }}
        />
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      contentContainerClassName="gap-5 px-5 pt-2"
    >
      <Text textRole="footnote" className="text-foreground-muted">
        {props.description}
      </Text>
      {problem === null ? null : <ErrorBanner message={problem} />}
      {props.children}
    </FitSheet>
  );
}

export function CrewField({
  label,
  ...input
}: { readonly label: string } & ComponentProps<typeof AppTextInput>) {
  return (
    <View className="gap-2">
      <Text textRole="footnote" className="px-2 font-t3-medium text-foreground-muted">
        {label}
      </Text>
      <AppTextInput
        accessibilityLabel={label}
        {...input}
        {...(input.multiline
          ? { textAlignVertical: "top" as const, className: "min-h-24" }
          : undefined)}
      />
    </View>
  );
}

/** A row that says what is chosen and opens the menu to choose another. */
export function MenuRow(props: {
  readonly label: string;
  readonly value: string;
  readonly leading?: ReactNode;
  readonly actions: ComponentProps<typeof Menu>["actions"];
  readonly onPick: (id: string) => void;
}) {
  return (
    <Menu
      accessibilityRole="button"
      accessibilityLabel={`${props.label}, ${props.value}`}
      actions={props.actions}
      onPressAction={({ nativeEvent }) => props.onPick(nativeEvent.event)}
    >
      <View className="bg-grouped-card">
        <ListRowLayout
          label={props.label}
          leading={props.leading}
          accessory={
            <View className="max-w-[60%] shrink flex-row items-center gap-1.5">
              <Text className="shrink text-right text-foreground-muted" numberOfLines={1}>
                {props.value}
              </Text>
              <SymbolView
                name="chevron.up.chevron.down"
                size={13}
                type="monochrome"
                tintColorClassName="accent-icon-muted"
              />
            </View>
          }
        />
      </View>
    </Menu>
  );
}

/** Which hub to make it on; nothing while there is only one. */
export function HubSection(props: {
  readonly hubs: ReadonlyArray<HubChoice>;
  readonly chosen: HubChoice | null;
  readonly choose: (environmentId: EnvironmentId) => void;
}) {
  const gt = useGT();
  if (props.hubs.length < 2 || !props.chosen) return null;
  return (
    <ListSection>
      <MenuRow
        label={gt`Hub`}
        value={props.chosen.label}
        actions={props.hubs.map((hub) => ({
          id: hub.environmentId,
          title: hub.label,
          state: hub === props.chosen ? ("on" as const) : ("off" as const),
        }))}
        onPick={(id) => {
          const hub = props.hubs.find(({ environmentId }) => environmentId === id);
          if (hub) props.choose(hub.environmentId);
        }}
      />
    </ListSection>
  );
}

/** Opens the thread of something just made; false when the hub has not listed it in time. */
export function useOpenMade(environmentId: EnvironmentId | null) {
  const selectDetail = useSelectWorkspaceDetail();
  return async (threadOf: (crew: Crew) => string | undefined): Promise<boolean> => {
    if (environmentId === null) return false;
    const thread =
      threadOf(currentCrew(environmentId)) ?? (await whenListed(threadOf, environmentId));
    if (!thread) return false;
    selectDetail({ name: "Thread", params: { environmentId, threadId: ThreadId.make(thread) } });
    return true;
  };
}
