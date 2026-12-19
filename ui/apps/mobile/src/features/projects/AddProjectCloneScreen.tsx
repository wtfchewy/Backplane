/** Clones a repository with the hub's git and opens it as a project. */
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import type { CloneJob } from "@t3tools/backplane/clone";
import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ErrorBanner } from "../../components/ui/ErrorBanner";
import { ListSection } from "../../components/ui/ListSection";
import { Progress } from "../../components/ui/Progress";
import { SelectionRow } from "../../components/ui/SelectionRow";
import { tryCopyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { tryOpenWebLink } from "../../lib/openExternalUrl";
import { waitForProject } from "../../state/entities";
import { CrewField, HubSection } from "../crew/CrewForm";
import { useHubChoice } from "../crew/useCrew";
import { useHub } from "../settings/hub/useHub";
import {
  AddProjectShell,
  getActiveRoute,
  stringParam,
  useOpenNewTaskDraft,
} from "./AddProjectScreen";
import { useClone } from "./useClone";

type CloneParams =
  | { readonly environmentId?: string | string[]; readonly repo?: string | string[] }
  | undefined;

const PROJECT_LISTED_MS = 15_000;
const NO_HUB = EnvironmentId.make("none");

export function AddProjectCloneScreen({ route }: StaticScreenProps<CloneParams>) {
  const gt = useGT();
  const navigation = useNavigation();
  const openDraft = useOpenNewTaskDraft();
  const hubs = useHubChoice(stringParam(route.params?.environmentId) as EnvironmentId | null);
  const environmentId = hubs.chosen?.environmentId ?? null;
  const [repo, setRepo] = useState(stringParam(route.params?.repo) ?? "");
  const [parent, setParent] = useState("");
  const clone = useClone(useHub(environmentId ?? NO_HUB), repo, parent);
  const { dest, job, problem } = clone;

  const open = async (done: CloneJob) => {
    if (environmentId === null) return;
    const origin = getActiveRoute(navigation);
    const projectId = ProjectId.make(done.project);
    const project = await waitForProject({ environmentId, projectId }, PROJECT_LISTED_MS);
    if (project) await openDraft({ environmentId, projectId, title: project.title }, origin);
  };
  // A clone with nothing to read opens by itself.
  const finished = job?.state === "done" && !job.hold ? job.project : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the project when the hub says the clone is done
  useEffect(() => {
    if (finished && job) void open(job);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once for each clone that finished
  }, [finished]);

  if (job && job.state !== "cancelled") {
    return (
      <AddProjectShell title={gt`Clone from Git`}>
        <JobCard
          job={job}
          problem={problem}
          cancel={() => clone.cancel(job)}
          retry={() => clone.retry(job)}
          back={clone.back}
          signIn={() => {
            clone.back();
            clone.askSignIn();
          }}
          open={() => void open(job)}
        />
      </AddProjectShell>
    );
  }
  const said = problem ?? (repo.trim() && dest && !dest.ok ? dest.error : null);
  return (
    <AddProjectShell title={gt`Clone from Git`}>
      <View className="gap-5">
        <HubSection {...hubs} />
        <CrewField
          label={gt`Repository`}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder={gt`owner/name or a Git address`}
          value={repo}
          onChangeText={setRepo}
        />
        <Repositories clone={clone} repo={repo} choose={setRepo} />
        <CrewField
          label={gt`Folder to put it in`}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={dest?.defaultParent}
          value={parent}
          onChangeText={setParent}
        />
        {dest?.ok && dest.destShown ? (
          <Text textRole="footnote" className="px-2 text-foreground-muted">
            {dest.same
              ? gt`Already cloned in ${{ path: dest.destShown }}`
              : gt`Into ${{ path: dest.destShown }}`}
          </Text>
        ) : null}
        {said ? <ErrorBanner message={said} /> : null}
        <Button
          label={dest?.same ? gt`Add project` : gt({ context: "verb, clones a repository" })`Clone`}
          tone="primary"
          fullWidth
          disabled={!dest?.ok || repo.trim() === ""}
          onPress={clone.start}
        />
      </View>
    </AddProjectShell>
  );
}

function Repositories(props: {
  readonly clone: ReturnType<typeof useClone>;
  readonly repo: string;
  readonly choose: (repo: string) => void;
}) {
  const gt = useGT();
  const { repos, signIn, askSignIn } = props.clone;
  if (signIn?.state === "waiting" || signIn?.state === "starting") {
    if (!signIn.code) return <AppActivityIndicator colorClassName="accent-icon-muted" />;
    return (
      <ListSection title={gt`Sign in to GitHub`}>
        <View className="gap-3 px-4 py-4">
          <Text className="text-base text-foreground">{gt`Enter this code on GitHub:`}</Text>
          <Text selectable className="text-center font-mono text-2xl text-foreground">
            {signIn.code}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Button
              label={gt`Copy code and open GitHub`}
              tone="primary"
              size="compact"
              onPress={() => {
                void tryCopyTextWithHaptic(signIn.code).then(() => tryOpenWebLink(signIn.url));
              }}
            />
            <Button label={gt`Cancel`} size="compact" onPress={() => askSignIn({ cancel: true })} />
          </View>
        </View>
      </ListSection>
    );
  }
  return (
    <>
      {signIn?.state === "failed" ? <ErrorBanner message={signIn.error} /> : null}
      {repos && repos.repos.length > 0 ? (
        <ListSection title={gt`Your repositories`}>
          {repos.repos.map((found, index) => (
            <SelectionRow
              key={found.value}
              title={found.name}
              {...(found.description ? { subtitle: found.description } : {})}
              icon={found.private ? "lock" : "arrow.triangle.branch"}
              selected={props.repo === found.value}
              isLast={index === repos.repos.length - 1}
              onPress={() => props.choose(found.value)}
            />
          ))}
        </ListSection>
      ) : repos?.loading ? (
        <Text className="px-2 text-sm text-foreground-muted">
          {gt`Looking for your repositories…`}
        </Text>
      ) : repos?.hint ? (
        <View className="gap-3 px-2">
          <Text className="text-sm text-foreground-muted">{repos.hint}</Text>
          {repos.state === "signedout" ? (
            <Button label={gt`Sign in to GitHub`} size="compact" onPress={() => askSignIn()} />
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function JobCard(props: {
  readonly job: CloneJob;
  readonly problem: string | null;
  readonly cancel: () => void;
  readonly retry: () => void;
  readonly back: () => void;
  readonly signIn: () => void;
  readonly open: () => void;
}) {
  const gt = useGT();
  const { job } = props;
  const failed = job.state === "failed";
  return (
    <View className="gap-5">
      <ListSection>
        <View className="gap-3 px-4 py-4">
          <View className="flex-row items-center gap-3">
            <SymbolView
              name={failed ? "exclamationmark.triangle" : "arrow.triangle.branch"}
              size={18}
              tintColorClassName={failed ? "accent-danger-foreground" : "accent-icon-muted"}
            />
            <Text className="min-w-0 flex-1 font-t3-medium text-base" numberOfLines={2}>
              {job.repo}
            </Text>
          </View>
          <Text className="text-sm text-foreground-muted">
            {failed ? gt`Could not clone` : job.phase}
          </Text>
          {job.state === "running" ? (
            <Progress label={job.phase} {...(job.pct === null ? {} : { percent: job.pct })} />
          ) : null}
          {job.detail ? (
            <Text className="text-xs tabular-nums text-foreground-muted" numberOfLines={1}>
              {job.detail}
            </Text>
          ) : null}
          {job.notes.map((note) => (
            <Text key={note} className="text-sm text-foreground">
              {note}
            </Text>
          ))}
        </View>
      </ListSection>
      {job.error ? <ErrorBanner message={job.error} /> : null}
      {props.problem ? <ErrorBanner message={props.problem} /> : null}
      <View className="flex-row flex-wrap gap-2">
        {job.state === "running" ? (
          <Button label={gt`Cancel`} onPress={props.cancel} />
        ) : failed ? (
          <>
            <Button label={gt`Try again`} tone="primary" onPress={props.retry} />
            {job.signin ? <Button label={gt`Sign in to GitHub`} onPress={props.signIn} /> : null}
            <Button label={gt`Back`} onPress={props.back} />
          </>
        ) : (
          <Button label={gt`Open project`} tone="primary" onPress={props.open} />
        )}
      </View>
    </View>
  );
}
