import type { StaticScreenProps } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import { createBot } from "@t3tools/backplane/crew";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";

import { CrewField, CrewForm, HubSection, useOpenMade } from "./CrewForm";
import { useCrew, useHubChoice } from "./useCrew";

export type CrewRouteParams = { readonly environmentId?: EnvironmentId } | undefined;

const FIRST_NAME = "Bub";

/** The first bot is the uberbot: the one that looks after the others. */
export function NewBotSheet({ route }: StaticScreenProps<CrewRouteParams>) {
  const gt = useGT();
  const hubs = useHubChoice(route.params?.environmentId ?? null);
  const environmentId = hubs.chosen?.environmentId ?? null;
  const first = useCrew(environmentId).bots.length === 0;
  const openMade = useOpenMade(environmentId);
  const [typed, setTyped] = useState<string | null>(null);
  const [persona, setPersona] = useState("");
  const name = typed ?? (first ? FIRST_NAME : "");
  return (
    <CrewForm
      title={gt`New bot`}
      description={
        first
          ? gt`Your first bot looks after the others.`
          : gt`A bot keeps its own chat, memory and routines.`
      }
      submitLabel={gt`Create bot`}
      canSubmit={name.trim().length > 0 && environmentId !== null}
      submit={async () => {
        const hub = environmentId === null ? undefined : liveHub(environmentId);
        if (!hub) throw new Error(gt`This hub is not connected.`);
        const id = await createBot(hub, {
          name: name.trim(),
          persona: persona.trim(),
          uber: first,
        });
        return openMade((crew) => crew.bots.find((bot) => bot.id === id)?.thread);
      }}
    >
      <HubSection {...hubs} />
      <CrewField label={gt`Name`} value={name} maxLength={24} onChangeText={setTyped} />
      <CrewField
        label={gt`What it does`}
        multiline
        value={persona}
        placeholder={gt`Reviews layouts for noise and return paths`}
        onChangeText={setPersona}
      />
    </CrewForm>
  );
}
