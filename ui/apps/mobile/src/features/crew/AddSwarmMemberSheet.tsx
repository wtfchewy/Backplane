import type { StaticScreenProps } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import { actOnSwarm } from "@t3tools/backplane/swarm";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";

import { CrewForm } from "./CrewForm";
import {
  memberFrom,
  MemberFields,
  NoAgents,
  useReadyAgents,
  type MemberDraft,
} from "./swarmMembers";

export function AddSwarmMemberSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId; readonly room: string }>) {
  const gt = useGT();
  const { environmentId, room } = route.params;
  const agents = useReadyAgents(environmentId);
  const [draft, setDraft] = useState<MemberDraft>({ key: 0, choice: null, role: "" });
  return (
    <CrewForm
      title={gt`Add a member`}
      description={gt`It reads the board and joins in.`}
      submitLabel={gt`Add`}
      canSubmit={agents.length > 0}
      submit={() => {
        const hub = liveHub(environmentId);
        const member = memberFrom(draft, agents);
        if (!hub || !member) throw new Error(gt`This hub is not connected.`);
        return actOnSwarm(hub, room, "add", { member });
      }}
    >
      {agents.length === 0 ? (
        <NoAgents />
      ) : (
        <MemberFields agents={agents} draft={draft} onChange={setDraft} />
      )}
    </CrewForm>
  );
}
