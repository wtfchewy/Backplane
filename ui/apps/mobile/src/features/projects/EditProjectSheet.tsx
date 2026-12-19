/** A project's name and colour, and taking it off the list: what the hub keeps of one. */
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { projectIconColorName } from "@t3tools/backplane/map";
import { reason } from "@t3tools/backplane/rpc";
import { ProjectId, type EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { ProjectFavicon } from "../../components/ProjectFavicon";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { ErrorBanner } from "../../components/ui/ErrorBanner";
import { FitSheet } from "../../components/ui/FitSheet";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListSection } from "../../components/ui/ListSection";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { useProject } from "../../state/entities";
import { CrewField } from "../crew/CrewForm";
import { useHub } from "../settings/hub/useHub";

interface BadgeColor {
  readonly name: string;
  readonly css: string;
}

const spoken = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replaceAll("-", " ");

export function EditProjectSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId; readonly projectId: string }>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, projectId } = route.params;
  const hub = useHub(environmentId);
  const project = useProject({ environmentId, projectId: ProjectId.make(projectId) });
  const [colors, setColors] = useState<ReadonlyArray<BadgeColor>>([]);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub which colours it offers
  useEffect(() => {
    void hub?.call<{ readonly colors: ReadonlyArray<BadgeColor> }>("badge.list").then(
      (list) => setColors(list.colors),
      (error: unknown) => setProblem(reason(error)),
    );
  }, [hub]);
  if (!project) return null;
  const name = typed ?? project.title;

  const act = async (action: string, extra: Readonly<Record<string, string>> = {}) => {
    if (!hub) {
      setProblem(gt`This hub is not connected.`);
      return false;
    }
    setBusy(true);
    const refused = await hub
      .call("project.act", { project: projectId, action, ...extra })
      .then(() => null, reason);
    setProblem(refused);
    setBusy(false);
    return refused === null;
  };
  const save = async () => {
    const title = name.trim();
    if (!title || busy) return;
    if (title === project.title || (await act("rename", { title }))) navigation.goBack();
  };
  const remove = () =>
    void Dialog.confirm({
      title: gt`Remove "${{ project: project.title }}" from Backplane?`,
      message: gt`Its files stay on disk.`,
      confirmText: gt({ context: "verb, confirm button" })`Remove`,
      destructive: true,
      onConfirm: () =>
        void act("remove").then((done) => {
          if (done) navigation.dispatch(StackActions.popToTop());
        }),
    });
  const current = project.projectIcon?.kind === "lucide" ? project.projectIcon.color : null;
  return (
    <FitSheet
      header={
        <SheetHeader
          title={gt`Edit project`}
          onCancel={() => navigation.goBack()}
          dismissDisabled={busy}
          confirm={{
            label: gt({ context: "verb, confirm button" })`Save`,
            disabled: !name.trim(),
            loading: busy,
            onPress: () => void save(),
          }}
        />
      }
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerClassName="gap-5 px-5 pt-2"
    >
      <View className="flex-row items-center gap-3 px-2">
        <ProjectFavicon
          environmentId={environmentId}
          faviconPath={project.faviconPath}
          projectIcon={project.projectIcon}
          size={32}
          projectTitle={name}
          workspaceRoot={project.workspaceRoot}
        />
        <Text
          className="min-w-0 flex-1 font-mono text-xs text-foreground-muted"
          numberOfLines={2}
          ellipsizeMode="middle"
        >
          {project.workspaceRoot}
        </Text>
      </View>
      {problem ? <ErrorBanner message={problem} /> : null}
      <CrewField label={gt`Name`} value={name} onChangeText={setTyped} />
      {colors.length > 0 ? (
        <ListSection title={gt`Color`}>
          <View className="flex-row flex-wrap gap-1 p-3">
            {colors.map((color) => {
              const selected = current === projectIconColorName(color.name);
              return (
                <Pressable
                  key={color.name}
                  accessibilityRole="radio"
                  accessibilityLabel={spoken(color.name)}
                  accessibilityState={{ checked: selected }}
                  disabled={busy}
                  className="size-11 items-center justify-center active:opacity-60"
                  onPress={() => void act("color", { value: color.name })}
                >
                  <View
                    className="size-7 items-center justify-center rounded-full"
                    style={{ backgroundColor: color.css }}
                  >
                    {selected ? (
                      <SymbolView name="checkmark" size={13} tintColor="white" weight="bold" />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </ListSection>
      ) : null}
      <ListSection>
        <ListActionRow
          icon="trash"
          tone="danger"
          label={gt`Remove from Backplane`}
          disabled={busy}
          onPress={remove}
        />
      </ListSection>
    </FitSheet>
  );
}
