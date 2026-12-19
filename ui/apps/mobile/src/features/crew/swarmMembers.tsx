/** Who is in a swarm that is being made: each one's agent, model and role. */
import { memberOf, type AgentChoice, type NewMember } from "@t3tools/backplane/swarm";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react-native";
import { View } from "react-native";

import { ProviderIcon } from "../../components/ProviderIcon";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { IconButton } from "../../components/ui/IconButton";
import { ListSection } from "../../components/ui/ListSection";
import { buildModelOptions, groupByProvider, type ProviderGroup } from "../../lib/modelOptions";
import { useServerConfigs } from "../../state/entities";
import { MenuRow } from "./CrewForm";

export interface MemberDraft {
  readonly key: number;
  /** Null until one is picked: the first agent that can start. */
  readonly choice: AgentChoice | null;
  readonly role: string;
}

/** The agents of a hub that can start now, each with its models. */
export function useReadyAgents(environmentId: EnvironmentId | null): ReadonlyArray<ProviderGroup> {
  const configs = useServerConfigs();
  const config = environmentId === null ? undefined : configs.get(environmentId);
  return groupByProvider(
    buildModelOptions(config, null, undefined, null).filter((option) => !option.isUnavailable),
  );
}

/** An agent's own default model, which the hub lists first. */
const firstChoice = (agents: ReadonlyArray<ProviderGroup>): AgentChoice | null => {
  const model = agents[0]?.models[0];
  return model ? { instance: model.selection.instanceId, model: model.selection.model } : null;
};

const modelOf = (agents: ReadonlyArray<ProviderGroup>, choice: AgentChoice | null) =>
  agents
    .flatMap(({ models }) => models)
    .find(
      ({ selection }) =>
        selection.instanceId === choice?.instance && selection.model === choice.model,
    );

/** What was picked, or the first agent where the picked one is not on this hub. */
const choiceOf = (draft: MemberDraft, agents: ReadonlyArray<ProviderGroup>) =>
  draft.choice && modelOf(agents, draft.choice) ? draft.choice : firstChoice(agents);

export function memberFrom(
  draft: MemberDraft,
  agents: ReadonlyArray<ProviderGroup>,
): NewMember | null {
  const choice = choiceOf(draft, agents);
  return choice && memberOf(choice, draft.role);
}

export function NoAgents() {
  return (
    <Text className="px-2 text-sm text-foreground-muted">
      <T>No agent is ready. Sign in to one in Settings › Accounts.</T>
    </Text>
  );
}

export function MemberFields(props: {
  readonly agents: ReadonlyArray<ProviderGroup>;
  readonly draft: MemberDraft;
  readonly onChange: (draft: MemberDraft) => void;
  readonly onRemove?: (() => void) | undefined;
}) {
  const gt = useGT();
  const { agents, draft } = props;
  const current = modelOf(agents, choiceOf(draft, agents));
  if (!current) return null;
  const models = agents.flatMap((agent) => agent.models);
  return (
    <ListSection>
      <MenuRow
        label={current.providerLabel}
        value={current.label}
        leading={
          <ProviderIcon
            provider={current.providerDriver}
            iconUrl={current.providerIconUrl}
            size={20}
          />
        }
        actions={agents.map((agent) => ({
          id: agent.providerKey,
          title: agent.providerLabel,
          subactions: agent.models.map((model) => ({
            id: model.key,
            title: model.label,
            state: model === current ? ("on" as const) : ("off" as const),
          })),
        }))}
        onPick={(key) => {
          const model = models.find((option) => option.key === key);
          if (!model) return;
          const { instanceId, model: slug } = model.selection;
          props.onChange({ ...draft, choice: { instance: instanceId, model: slug } });
        }}
      />
      <View className="flex-row items-center border-t border-border-subtle pe-1">
        <AppTextInput
          className="min-w-0 flex-1 rounded-none border-0 bg-transparent px-4"
          accessibilityLabel={gt`Role`}
          placeholder={gt`Role (optional)`}
          maxLength={40}
          value={draft.role}
          onChangeText={(role) => props.onChange({ ...draft, role })}
        />
        {props.onRemove ? (
          <IconButton
            icon="xmark"
            accessibilityLabel={gt`Remove this member`}
            tintColorClassName="accent-icon-muted"
            onPress={props.onRemove}
          />
        ) : null}
      </View>
    </ListSection>
  );
}
