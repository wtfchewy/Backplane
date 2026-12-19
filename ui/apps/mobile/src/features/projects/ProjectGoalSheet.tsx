import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { GOAL_TEMPLATE, hasGoal, type ProjectHome } from "@t3tools/backplane/projectHome";
import { reason } from "@t3tools/backplane/rpc";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppTextInput } from "../../components/ui/AppText";
import { ErrorBanner } from "../../components/ui/ErrorBanner";
import { FitSheet } from "../../components/ui/FitSheet";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { useHub } from "../settings/hub/useHub";

export function ProjectGoalSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId; readonly projectId: string }>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, projectId: project } = route.params;
  const hub = useHub(environmentId);
  /** The edit and the goal it started from, so a goal an agent changed meanwhile is not written over. */
  const [draft, setDraft] = useState<{ readonly text: string; readonly revision: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the goal from the project's folder when the sheet opens
  useEffect(() => {
    void hub?.call<ProjectHome>("project.home", { project }).then(
      ({ intent, revision = "" }) =>
        setDraft((held) => held ?? { text: hasGoal(intent) ? intent : GOAL_TEMPLATE, revision }),
      (error: unknown) => setProblem(reason(error)),
    );
  }, [hub, project]);
  const save = () => {
    if (!hub || !draft || busy) return;
    setBusy(true);
    setProblem(null);
    void hub.call("project.home", { project, op: "intent", ...draft }).then(
      () => navigation.goBack(),
      (error: unknown) => {
        setProblem(reason(error));
        setBusy(false);
      },
    );
  };
  return (
    <FitSheet
      header={
        <SheetHeader
          title={gt`Goal & notes`}
          onCancel={() => navigation.goBack()}
          dismissDisabled={busy}
          confirm={{
            label: gt({ context: "verb, confirm button" })`Save`,
            disabled: !hub || !draft?.revision,
            loading: busy,
            onPress: save,
          }}
        />
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
      contentContainerClassName="gap-4 px-5 pt-2"
    >
      {problem ? <ErrorBanner message={problem} /> : null}
      {draft ? (
        <AppTextInput
          multiline
          scrollEnabled={false}
          accessibilityLabel={gt`Goal & notes`}
          className="min-h-64 font-mono text-sm"
          textAlignVertical="top"
          value={draft.text}
          onChangeText={(text) => setDraft({ ...draft, text })}
        />
      ) : problem ? null : (
        <AppActivityIndicator colorClassName="accent-icon-muted" />
      )}
    </FitSheet>
  );
}
