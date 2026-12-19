/** Which agent and model a member runs on: the composer's own picker. */
import type { EnvironmentId } from "@t3tools/contracts";

import { ProviderModelPicker } from "~/components/chat/ProviderModelPicker";
import { usePrimarySettings } from "~/hooks/useSettings";
import { getAppModelOptionsForInstance } from "~/modelSelection";
import {
  deriveProviderInstanceEntries,
  isProviderInstancePickerReady,
  type ProviderInstanceEntry,
} from "~/providerInstances";
import { useEnvironmentProviders } from "~/state/environments";
import type { AgentChoice } from "@t3tools/backplane/swarm";

/** The agents of this hub that can start now. */
export function useReadyAgents(
  environmentId: EnvironmentId | null,
): ReadonlyArray<ProviderInstanceEntry> {
  const providers = useEnvironmentProviders();
  const held = environmentId === null ? undefined : providers.get(environmentId);
  return deriveProviderInstanceEntries(held ?? []).filter(isProviderInstancePickerReady);
}

/** An agent's own default model, which the hub lists first. */
export const firstChoice = (agent: ProviderInstanceEntry): AgentChoice => ({
  instance: agent.instanceId,
  model: agent.models[0]?.slug ?? "",
});

export function AgentPicker(props: {
  readonly environmentId: EnvironmentId | null;
  readonly agents: ReadonlyArray<ProviderInstanceEntry>;
  readonly choice: AgentChoice;
  readonly onChange: (choice: AgentChoice) => void;
}) {
  const settings = usePrimarySettings();
  const { agents, choice } = props;
  const models = new Map(
    agents.map((agent) => [agent.instanceId, getAppModelOptionsForInstance(settings, agent)]),
  );
  return (
    <ProviderModelPicker
      environmentId={props.environmentId}
      activeInstanceId={choice.instance}
      model={choice.model}
      lockedProvider={null}
      instanceEntries={agents}
      modelOptionsByInstance={models}
      onInstanceModelChange={(instance, model) => props.onChange({ instance, model })}
    />
  );
}
