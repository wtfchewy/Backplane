import type { StaticScreenProps } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import { CHATS_PROJECT_ID, isCrewProject, roomThreadId } from "@t3tools/backplane/crew";
import { createSwarm, MAX_MEMBERS, MIN_MEMBERS } from "@t3tools/backplane/swarm";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { ListSection } from "../../components/ui/ListSection";
import { useProjects } from "../../state/entities";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { CrewField, CrewForm, HubSection, MenuRow } from "./CrewForm";
import {
  memberFrom,
  MemberFields,
  NoAgents,
  useReadyAgents,
  type MemberDraft,
} from "./swarmMembers";
import { useHubChoice } from "./useCrew";

type NewSwarmParams =
  | { readonly environmentId?: EnvironmentId; readonly projectId?: string }
  | undefined;

export function NewSwarmSheet({ route }: StaticScreenProps<NewSwarmParams>) {
  const gt = useGT();
  const selectDetail = useSelectWorkspaceDetail();
  const hubs = useHubChoice(route.params?.environmentId ?? null);
  const environmentId = hubs.chosen?.environmentId ?? null;
  const agents = useReadyAgents(environmentId);
  const projects = useProjects().filter(
    (project) =>
      project.environmentId === environmentId &&
      project.id !== CHATS_PROJECT_ID &&
      !isCrewProject(project.id),
  );
  const [picked, setPicked] = useState(route.params?.projectId ?? null);
  const [topic, setTopic] = useState("");
  const [goal, setGoal] = useState("");
  const [seed, setSeed] = useState("");
  const [drafts, setDrafts] = useState<ReadonlyArray<MemberDraft>>([
    { key: 0, choice: null, role: "" },
    { key: 1, choice: null, role: "" },
  ]);
  const project = projects.find(({ id }) => id === picked) ?? projects[0];
  const start = async () => {
    const hub = environmentId === null ? undefined : liveHub(environmentId);
    if (!hub || !project || environmentId === null) {
      throw new Error(gt`This hub is not connected.`);
    }
    const { room, failed } = await createSwarm(hub, {
      project: project.id,
      topic: topic.trim(),
      members: drafts.flatMap((draft) => memberFrom(draft, agents) ?? []),
      ...(goal.trim() ? { goal: goal.trim() } : {}),
      ...(seed.trim() ? { seed: seed.trim() } : {}),
    });
    if (failed.length > 0) Dialog.alert(gt`Not every member started`, failed.join("\n"));
    selectDetail({
      name: "Thread",
      params: { environmentId, threadId: ThreadId.make(roomThreadId(room)) },
    });
    return true;
  };
  return (
    <CrewForm
      title={gt`New swarm`}
      description={gt`Several agents work on one goal and talk on one board. Nobody leads.`}
      submitLabel={gt`Start`}
      canSubmit={project !== undefined && topic.trim().length > 0 && agents.length > 0}
      submit={start}
    >
      {route.params?.projectId === undefined ? <HubSection {...hubs} /> : null}
      <ListSection>
        <MenuRow
          label={gt`Project`}
          value={project?.title ?? gt`Choose a project`}
          actions={projects.map(({ id, title }) => ({
            id,
            title,
            state: id === project?.id ? ("on" as const) : ("off" as const),
          }))}
          onPick={setPicked}
        />
      </ListSection>
      <CrewField label={gt`Topic`} value={topic} maxLength={60} onChangeText={setTopic} />
      <CrewField label={gt`Goal (optional)`} value={goal} onChangeText={setGoal} />
      <CrewField
        label={gt`First message (optional)`}
        multiline
        value={seed}
        onChangeText={setSeed}
      />
      <View className="gap-2">
        <Text textRole="footnote" className="px-2 font-t3-medium text-foreground-muted">
          {gt`Members`}
        </Text>
        {agents.length === 0 ? <NoAgents /> : null}
        {drafts.map((draft) => (
          <MemberFields
            key={draft.key}
            agents={agents}
            draft={draft}
            onChange={(next) =>
              setDrafts(drafts.map((held) => (held.key === next.key ? next : held)))
            }
            onRemove={
              drafts.length > MIN_MEMBERS
                ? () => setDrafts(drafts.filter((held) => held.key !== draft.key))
                : undefined
            }
          />
        ))}
        {agents.length > 0 && drafts.length < MAX_MEMBERS ? (
          <Button
            label={gt`Add a member`}
            icon="plus"
            tone="text"
            size="compact"
            onPress={() => {
              const last = drafts.at(-1)!;
              setDrafts([...drafts, { key: last.key + 1, choice: last.choice, role: "" }]);
            }}
          />
        ) : null}
      </View>
    </CrewForm>
  );
}
